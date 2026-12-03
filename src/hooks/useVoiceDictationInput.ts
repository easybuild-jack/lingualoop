'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import { useSpeakingStore } from '@/store/useSpeakingStore'
import { streamAiChatCompletion, type AiClientConfig, type AiChatMessage } from '@/lib/aiClient'
import { isAsrReady, transcribeSpeech } from '@/lib/speaking/asrConfig'
import { isRecordingSupported, startVoiceRecording, type VoiceRecording } from '@/lib/speaking/recorder'
import {
  isSpeechRecognitionSupported,
  startSpeechCapture,
  type SpeechCapture,
} from '@/lib/speaking/speechRecognition'

export type VoiceInputPhase = 'idle' | 'recording' | 'recognizing' | 'polishing'

const MIN_RECORD_MS = 250
const MIN_SILENCE_PEAK = 0.008
const MIN_POLISH_LENGTH = 6

const POLISH_SYSTEM_PROMPT = `你是语音输入整理助手。用户刚刚通过语音录入了一段准备发给英语学习 AI 助教的口语文本。
你的唯一任务是：将 <transcript> 标签内的原始语音转写整理成通顺、清晰、自然的书面提问或表达。

必须严格遵守以下规则：
1. 去除口语中的语气词、填充词和无效口头禅（如“嗯、啊、呃、那个、就是说、然后呢、对吧”等），合并重复、卡顿和自我纠正的表达。
2. 修正明显的语音同音误识别，理顺语序，并补充恰当的标点符号。
3. 严格保留用户的原始意图以及所有英文单词、短语、音标和专业术语，不要随意删减关键信息，也不要强行翻译英文。
4. 严禁回答、解释或续写用户输入中的问题！你只是整理用户的原话。
5. 直接输出整理后的纯文本，不要添加引号、前缀说明、标签或任何额外解释。`

/** 润色任务需要低延迟，若是深度思考模型则优先降级到对应的快速对话模型 */
function resolveFastPolishConfig(config: AiClientConfig): AiClientConfig {
  let model = config.model?.trim() || 'deepseek-flash'
  const lowerModel = model.toLowerCase()
  const lowerEndpoint = (config.endpoint || '').toLowerCase()

  if (lowerModel.includes('reasoner') || lowerModel.includes('r1')) {
    if (lowerEndpoint.includes('siliconflow')) {
      model = 'deepseek-ai/DeepSeek-V3'
    } else if (lowerEndpoint.includes('deepseek')) {
      model = 'deepseek-flash'
    }
  }

  return {
    ...config,
    model,
    temperature: 0.2,
    maxTokens: 1024,
  }
}

function joinInputText(base: string, addition: string): string {
  const cleanAdd = addition.trimStart()
  if (!base.trim()) return cleanAdd
  if (!cleanAdd) return base
  const needsSpace = /[A-Za-z0-9]$/.test(base) && /^[A-Za-z0-9]/.test(cleanAdd)
  const separator = base.endsWith('\n') || base.endsWith(' ') ? '' : needsSpace ? ' ' : '\n'
  return `${base}${separator}${cleanAdd}`
}

function stripAccidentalWrapping(text: string): string {
  return text
    .replace(/^<\/?transcript>\s*/i, '')
    .replace(/\s*<\/?transcript>$/i, '')
    .replace(/^[“"「『]+/, '')
    .replace(/[”"」』]+$/, '')
}

interface UseVoiceDictationInputOptions {
  /** 当前输入框文本 */
  value: string
  /** 写入输入框文本 */
  onChange: (next: string) => void
  /** 是否处于激活上下文（如抽屉打开）；关闭时自动中止 */
  active: boolean
  /** 完成后聚焦输入框 */
  onDoneFocus?: () => void
}

export function useVoiceDictationInput({
  value,
  onChange,
  active,
  onDoneFocus,
}: UseVoiceDictationInputOptions) {
  const [phase, setPhase] = useState<VoiceInputPhase>('idle')
  const [micLevel, setMicLevel] = useState(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [canRestoreRaw, setCanRestoreRaw] = useState(false)

  const phaseRef = useRef<VoiceInputPhase>('idle')
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const onDoneFocusRef = useRef(onDoneFocus)

  useEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
    onDoneFocusRef.current = onDoneFocus
  }, [value, onChange, onDoneFocus])

  const updatePhase = useCallback((next: VoiceInputPhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const recordingRef = useRef<VoiceRecording | null>(null)
  const browserCaptureRef = useRef<SpeechCapture | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const timerRef = useRef<number | null>(null)
  const errorTimerRef = useRef<number | null>(null)

  const pressStartAtRef = useRef(0)
  const baseTextRef = useRef('')
  const rawTranscriptRef = useRef('')
  const modeRef = useRef<'doubao' | 'browser' | null>(null)
  const runIdRef = useRef(0)

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const showError = useCallback((msg: string) => {
    setError(msg)
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current)
    }
    errorTimerRef.current = window.setTimeout(() => {
      setError(null)
      errorTimerRef.current = null
    }, 5000)
  }, [])

  const dismissError = useCallback(() => {
    setError(null)
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current)
      errorTimerRef.current = null
    }
  }, [])

  const cancel = useCallback(
    (restoreBase = false) => {
      runIdRef.current += 1
      clearTimers()
      recordingRef.current?.abort()
      recordingRef.current = null
      browserCaptureRef.current?.abort()
      browserCaptureRef.current = null
      abortRef.current?.abort()
      abortRef.current = null
      modeRef.current = null
      setMicLevel(0)
      setElapsedMs(0)

      if (restoreBase && phaseRef.current === 'recording') {
        onChangeRef.current(baseTextRef.current)
      }
      updatePhase('idle')
    },
    [clearTimers, updatePhase]
  )

  // 抽屉关闭或组件卸载时清理录音和请求
  useEffect(() => {
    if (!active && phaseRef.current !== 'idle') {
      cancel(true)
    }
  }, [active, cancel])

  useEffect(() => {
    return () => {
      cancel(false)
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current)
      }
    }
  }, [cancel])

  const polishAndFill = useCallback(
    async (rawText: string, runId: number) => {
      const cleanedRaw = rawText.trim()
      if (!cleanedRaw) {
        updatePhase('idle')
        return
      }

      rawTranscriptRef.current = cleanedRaw
      const baseText = baseTextRef.current

      // 第一时间回填原文，避免干等
      onChangeRef.current(joinInputText(baseText, cleanedRaw))

      const aiConfig = useAiAssistantStore.getState().aiConfig
      const canPolish =
        aiConfig.enabled !== false &&
        Boolean(aiConfig.apiKey?.trim()) &&
        cleanedRaw.length >= MIN_POLISH_LENGTH

      if (!canPolish) {
        setCanRestoreRaw(false)
        updatePhase('idle')
        onDoneFocusRef.current?.()
        return
      }

      updatePhase('polishing')
      const controller = new AbortController()
      abortRef.current = controller

      const messages: AiChatMessage[] = [
        { role: 'system', content: POLISH_SYSTEM_PROMPT },
        { role: 'user', content: `<transcript>${cleanedRaw}</transcript>` },
      ]

      let accumulated = ''
      try {
        const finalText = await streamAiChatCompletion(
          resolveFastPolishConfig(aiConfig),
          messages,
          (chunk) => {
            if (runIdRef.current !== runId) return
            accumulated += chunk
            const live = stripAccidentalWrapping(accumulated)
            if (live) {
              onChangeRef.current(joinInputText(baseText, live))
            }
          },
          controller.signal
        )

        if (runIdRef.current !== runId) return

        const polished = stripAccidentalWrapping((finalText || accumulated).trim()).trim()
        if (polished) {
          onChangeRef.current(joinInputText(baseText, polished))
          setCanRestoreRaw(polished !== cleanedRaw)
        } else {
          onChangeRef.current(joinInputText(baseText, cleanedRaw))
          setCanRestoreRaw(false)
        }
      } catch (err) {
        if (runIdRef.current !== runId) return
        // 润色失败时保留原文，不丢失用户刚才说的话
        onChangeRef.current(joinInputText(baseText, cleanedRaw))
        setCanRestoreRaw(false)
        if (!controller.signal.aborted) {
          const msg = err instanceof Error ? err.message : '润色失败'
          showError(`已保留识别原文（自动优化失败：${msg}）`)
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
        }
        if (runIdRef.current === runId) {
          updatePhase('idle')
          onDoneFocusRef.current?.()
        }
      }
    },
    [showError, updatePhase]
  )

  const startRecording = useCallback(() => {
    if (phaseRef.current !== 'idle') return

    dismissError()
    setCanRestoreRaw(false)
    rawTranscriptRef.current = ''
    baseTextRef.current = valueRef.current
    pressStartAtRef.current = Date.now()
    const runId = ++runIdRef.current

    const { asr, tts } = useSpeakingStore.getState()
    const doubaoReady = asr.provider === 'doubao' && isAsrReady(asr, tts).ready && isRecordingSupported()
    const browserReady = isSpeechRecognitionSupported()

    if (doubaoReady) {
      modeRef.current = 'doubao'
      updatePhase('recording')
      setElapsedMs(0)
      setMicLevel(0)

      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - pressStartAtRef.current)
      }, 100)

      recordingRef.current = startVoiceRecording({
        onLevel: (level) => {
          if (runIdRef.current === runId) setMicLevel(level)
        },
      })
      return
    }

    if (browserReady) {
      modeRef.current = 'browser'
      updatePhase('recording')
      setElapsedMs(0)
      setMicLevel(0.35)

      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - pressStartAtRef.current)
      }, 100)

      browserCaptureRef.current = startSpeechCapture({
        lang: 'zh-CN',
        onInterim: (interim) => {
          if (runIdRef.current !== runId || phaseRef.current !== 'recording') return
          if (interim.trim()) {
            onChangeRef.current(joinInputText(baseTextRef.current, interim))
          }
        },
      })
      return
    }

    showError('当前浏览器不支持语音输入，请在「偏好设置 → 语音设置」配置豆包语音识别')
  }, [dismissError, showError, updatePhase])

  const stopRecording = useCallback(async () => {
    if (phaseRef.current !== 'recording') return

    const runId = runIdRef.current
    const heldMs = Date.now() - pressStartAtRef.current
    const activeMode = modeRef.current

    clearTimers()
    setMicLevel(0)
    setElapsedMs(0)

    if (heldMs < MIN_RECORD_MS) {
      recordingRef.current?.abort()
      recordingRef.current = null
      browserCaptureRef.current?.abort()
      browserCaptureRef.current = null
      modeRef.current = null
      onChangeRef.current(baseTextRef.current)
      updatePhase('idle')
      showError('说话时间太短，请点击开始说话后再结束')
      return
    }

    if (activeMode === 'browser') {
      const capture = browserCaptureRef.current
      browserCaptureRef.current = null
      modeRef.current = null
      if (!capture) {
        updatePhase('idle')
        return
      }

      updatePhase('recognizing')
      capture.stop()
      const { transcript, error: speechErr } = await capture.result
      if (runIdRef.current !== runId) return

      if (speechErr && !transcript.trim()) {
        onChangeRef.current(baseTextRef.current)
        updatePhase('idle')
        showError(speechErr)
        return
      }

      if (!transcript.trim()) {
        onChangeRef.current(baseTextRef.current)
        updatePhase('idle')
        showError('未识别到有效语音，请靠近麦克风重试')
        return
      }

      await polishAndFill(transcript, runId)
      return
    }

    if (activeMode === 'doubao') {
      const rec = recordingRef.current
      recordingRef.current = null
      modeRef.current = null
      if (!rec) {
        updatePhase('idle')
        return
      }

      updatePhase('recognizing')
      try {
        const audio = await rec.stop()
        if (runIdRef.current !== runId) return

        if (audio.peak < MIN_SILENCE_PEAK) {
          updatePhase('idle')
          showError('没有听到声音，请检查麦克风后重试')
          return
        }

        const { asr, tts } = useSpeakingStore.getState()
        const controller = new AbortController()
        abortRef.current = controller

        // AI 助手场景常为中英混说，统一走 auto 自动识别中英文
        const mixedAsr = {
          ...asr,
          doubao: {
            ...asr.doubao,
            language: 'auto' as const,
          },
        }

        const res = await transcribeSpeech(mixedAsr, tts, {
          audio: audio.blob,
          signal: controller.signal,
        })
        if (abortRef.current === controller) abortRef.current = null
        if (runIdRef.current !== runId) return

        if (!res.text.trim()) {
          updatePhase('idle')
          showError('未识别到有效语音，请重试')
          return
        }

        await polishAndFill(res.text, runId)
      } catch (err) {
        if (runIdRef.current !== runId) return
        updatePhase('idle')
        if (!abortRef.current?.signal.aborted) {
          const msg = err instanceof Error ? err.message : '语音识别失败'
          showError(msg)
        }
      }
      return
    }

    updatePhase('idle')
  }, [clearTimers, polishAndFill, showError, updatePhase])

  const restoreRaw = useCallback(() => {
    if (!rawTranscriptRef.current) return
    onChangeRef.current(joinInputText(baseTextRef.current, rawTranscriptRef.current))
    setCanRestoreRaw(false)
    onDoneFocusRef.current?.()
  }, [])

  const dismissRestoreRaw = useCallback(() => {
    setCanRestoreRaw(false)
  }, [])

  const toggleRecording = useCallback(() => {
    if (phaseRef.current === 'recording') {
      void stopRecording()
    } else if (phaseRef.current === 'idle') {
      startRecording()
    }
  }, [startRecording, stopRecording])

  return {
    phase,
    micLevel,
    elapsedMs,
    error,
    canRestoreRaw,
    startRecording,
    stopRecording,
    toggleRecording,
    cancel,
    restoreRaw,
    dismissRestoreRaw,
    dismissError,
  }
}

