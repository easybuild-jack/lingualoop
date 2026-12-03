'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Mic, Square, SkipForward, RotateCcw, Loader2, Play, AlertCircle } from 'lucide-react'
import type { WordItem } from '@/types'
import { useSpeakingStore } from '@/store/useSpeakingStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { audioEngine } from '@/core/audioEngine'
import { isAsrReady, transcribeSpeech } from '@/lib/speaking/asrConfig'
import { isRecordingSupported, startVoiceRecording, type VoiceRecording } from '@/lib/speaking/recorder'
import {
  isSpeechRecognitionSupported,
  startSpeechCapture,
  type SpeechCapture,
} from '@/lib/speaking/speechRecognition'
import {
  asrPronunciationAssessor,
  type PronunciationAssessmentResult,
} from '@/lib/pronunciation/assessor'

export type WordPracticeStep = 'speak' | 'spell'

interface WordPronunciationPanelProps {
  word: WordItem
  step: WordPracticeStep
  phoneticPreference: 'us' | 'uk'
  /** 默写页设为 true：隐藏识别出的英文拼写，避免剧透正确答案 */
  hideWordText?: boolean
  /** 发音完成（或用户评分后点击开始拼写）后切入拼写阶段，保持先读后拼模式 */
  onProceedToSpell: () => void
  /** 用户主动点击「跳过发音」或按 Enter/Esc 跳过时触发（同步将顶部按钮切为「仅拼写」） */
  onSkipPronunciation: () => void
  /** 用户在拼写阶段点击「重读」回到发音阶段 */
  onBackToSpeak: () => void
}

const MIN_RECORD_MS = 220
const MIN_SILENCE_PEAK = 0.012
const WORD_SILENCE_MS = 850
const MAX_WORD_RECORD_MS = 4500

export function WordPronunciationPanel({
  word,
  step,
  phoneticPreference,
  hideWordText = false,
  onProceedToSpell,
  onSkipPronunciation,
  onBackToSpeak,
}: WordPronunciationPanelProps) {
  const isKeySoundEnabled = useWorkspaceStore((s) => s.isKeySoundEnabled)
  const keySoundVolume = useWorkspaceStore((s) => s.keySoundVolume)

  const [phase, setPhase] = useState<'idle' | 'recording' | 'scoring'>('idle')
  const [micLevel, setMicLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PronunciationAssessmentResult | null>(null)
  const [userAudioUrl, setUserAudioUrl] = useState<string | null>(null)

  const recordingRef = useRef<VoiceRecording | null>(null)
  const speechCaptureRef = useRef<SpeechCapture | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoAdvanceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const runIdRef = useRef(0)

  const clearTimers = useCallback(() => {
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current)
      maxTimerRef.current = null
    }
    if (autoAdvanceRef.current) {
      clearTimeout(autoAdvanceRef.current)
      autoAdvanceRef.current = null
    }
  }, [])

  const revokeAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
      setUserAudioUrl(null)
    }
  }, [])

  const stopActiveCapture = useCallback(() => {
    runIdRef.current += 1
    clearTimers()
    recordingRef.current?.abort()
    recordingRef.current = null
    speechCaptureRef.current?.abort()
    speechCaptureRef.current = null
    abortRef.current?.abort()
    abortRef.current = null
    setMicLevel(0)
    setPhase('idle')
  }, [clearTimers])

  // 组件卸载时彻底释放麦克风、定时器与 Blob URL
  useEffect(() => {
    return () => {
      stopActiveCapture()
      revokeAudioUrl()
    }
  }, [stopActiveCapture, revokeAudioUrl])

  const finishWithAssessment = useCallback(
    (assessed: PronunciationAssessmentResult, runId: number) => {
      if (runId !== runIdRef.current) return
      setResult(assessed)
      setPhase('idle')

      if (assessed.score >= 75) {
        if (isKeySoundEnabled) {
          audioEngine.playCorrectSound(keySoundVolume)
        }
        // 高分达标后短暂展示分数即自动进入拼写阶段
        autoAdvanceRef.current = setTimeout(() => {
          if (runId === runIdRef.current) {
            onProceedToSpell()
          }
        }, 900)
      } else if (isKeySoundEnabled) {
        audioEngine.playBeepSound(keySoundVolume)
      }
    },
    [isKeySoundEnabled, keySoundVolume, onProceedToSpell]
  )

  const stopDoubaoAndScore = useCallback(
    async (runId: number) => {
      const rec = recordingRef.current
      recordingRef.current = null
      clearTimers()
      setMicLevel(0)
      if (!rec || runId !== runIdRef.current) return

      try {
        const audio = await rec.stop()
        if (runId !== runIdRef.current) return

        if (audio.durationMs < MIN_RECORD_MS || audio.peak < MIN_SILENCE_PEAK) {
          setPhase('idle')
          setError('未检测到清晰人声，请靠近麦克风再试一次')
          return
        }

        // 保存本地内存 Blob URL 供用户回放对比原声
        revokeAudioUrl()
        const url = URL.createObjectURL(audio.blob)
        audioUrlRef.current = url
        setUserAudioUrl(url)

        setPhase('scoring')
        const speakingState = useSpeakingStore.getState()
        const effectiveAsr = {
          ...speakingState.asr,
          doubao: {
            ...speakingState.asr.doubao,
            language: phoneticPreference === 'uk' ? ('en-GB' as const) : ('en-US' as const),
          },
        }
        const controller = new AbortController()
        abortRef.current = controller
        const transcribed = await transcribeSpeech(effectiveAsr, speakingState.tts, {
          audio: audio.blob,
          signal: controller.signal,
        })
        if (runId !== runIdRef.current) return

        const assessed = await asrPronunciationAssessor.assess({
          targetWord: word.name,
          targetPhoneticUs: word.phoneticUs,
          targetPhoneticUk: word.phoneticUk,
          recognizedText: transcribed.text,
          audioPeak: audio.peak,
          durationMs: audio.durationMs,
          engine: 'doubao',
        })
        finishWithAssessment(assessed, runId)
      } catch (err) {
        if (runId !== runIdRef.current) return
        setPhase('idle')
        const msg = err instanceof Error ? err.message : '发音评测失败，请重试或跳过'
        setError(msg)
      }
    },
    [clearTimers, revokeAudioUrl, phoneticPreference, word, finishWithAssessment]
  )

  const startRecording = useCallback(() => {
    if (phase !== 'idle') return
    clearTimers()
    setError(null)
    setResult(null)
    audioEngine.cancelPendingPlayback()

    const runId = ++runIdRef.current
    const speakingState = useSpeakingStore.getState()
    const useDoubao =
      speakingState.asr.provider === 'doubao' &&
      isAsrReady(speakingState.asr, speakingState.tts) &&
      isRecordingSupported()

    if (useDoubao) {
      setPhase('recording')
      const rec = startVoiceRecording({
        silenceMs: WORD_SILENCE_MS,
        idleMs: MAX_WORD_RECORD_MS,
        onLevel: (lvl) => {
          if (runId === runIdRef.current) setMicLevel(lvl)
        },
        onSilenceTimeout: () => {
          void stopDoubaoAndScore(runId)
        },
        onIdleTimeout: () => {
          void stopDoubaoAndScore(runId)
        },
      })
      recordingRef.current = rec
      maxTimerRef.current = setTimeout(() => {
        if (runId === runIdRef.current && recordingRef.current) {
          void stopDoubaoAndScore(runId)
        }
      }, MAX_WORD_RECORD_MS)
      return
    }

    if (isSpeechRecognitionSupported()) {
      setPhase('recording')
      const capture = startSpeechCapture({
        lang: phoneticPreference === 'uk' ? 'en-GB' : 'en-US',
      })
      speechCaptureRef.current = capture

      maxTimerRef.current = setTimeout(() => {
        if (runId === runIdRef.current && speechCaptureRef.current) {
          speechCaptureRef.current.stop()
        }
      }, MAX_WORD_RECORD_MS)

      capture.result
        .then(async (res) => {
          if (runId !== runIdRef.current) return
          clearTimers()
          speechCaptureRef.current = null
          if (res.error) {
            setPhase('idle')
            setError(res.error)
            return
          }
          setPhase('scoring')
          const assessed = await asrPronunciationAssessor.assess({
            targetWord: word.name,
            targetPhoneticUs: word.phoneticUs,
            targetPhoneticUk: word.phoneticUk,
            recognizedText: res.transcript,
            engine: 'browser',
          })
          finishWithAssessment(assessed, runId)
        })
        .catch(() => {
          if (runId !== runIdRef.current) return
          setPhase('idle')
          setError('浏览器语音识别失败，请重试或跳过发音')
        })
      return
    }

    setError('当前浏览器不支持麦克风识别，且未配置豆包 ASR，可直接跳过进入拼写')
  }, [phase, clearTimers, phoneticPreference, word, stopDoubaoAndScore, finishWithAssessment])

  const handleToggleRecord = useCallback(() => {
    if (phase === 'scoring') return
    if (phase === 'recording') {
      if (recordingRef.current) {
        void stopDoubaoAndScore(runIdRef.current)
      } else if (speechCaptureRef.current) {
        speechCaptureRef.current.stop()
      }
      return
    }
    startRecording()
  }, [phase, stopDoubaoAndScore, startRecording])

  const playUserRecording = useCallback(() => {
    if (!userAudioUrl) return
    const audio = new Audio(userAudioUrl)
    void audio.play().catch(() => undefined)
  }, [userAudioUrl])

  // 在「前置发音阶段」绑定便捷快捷键：Space 开始/停止录音，Enter / Esc 跳过进入拼写
  useEffect(() => {
    if (step !== 'speak') return
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        Boolean(document.querySelector('[role="dialog"]'))
      ) {
        return
      }

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault()
        handleToggleRecord()
      } else if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault()
        stopActiveCapture()
        if (result) {
          onProceedToSpell()
        } else {
          onSkipPronunciation()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [step, result, handleToggleRecord, stopActiveCapture, onProceedToSpell, onSkipPronunciation])

  const scoreToneClass =
    result?.grade === 'excellent'
      ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
      : result?.grade === 'good'
        ? 'text-primary border-primary/40 bg-primary/10'
        : result?.grade === 'fair'
          ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
          : 'text-destructive border-destructive/40 bg-destructive/10'

  // 拼写阶段：仅在已完成发音评分时展示极简分数胶囊；跳过发音时不渲染占位
  if (step === 'spell') {
    if (!result) return null
    return (
      <div className="flex items-center justify-center gap-2 min-h-7 text-xs select-none">
        <span className={`px-2 py-0.5 rounded-full border font-medium tabular-nums ${scoreToneClass}`}>
          发音 {result.score} 分
        </span>
        {userAudioUrl && (
          <button
            type="button"
            onClick={playUserRecording}
            className="h-6 px-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 transition-colors cursor-pointer"
            title="回放刚才的录音"
          >
            <Play className="size-3" />
            <span>听我的录音</span>
          </button>
        )}
        <button
          type="button"
          onClick={onBackToSpeak}
          className="h-6 px-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 transition-colors cursor-pointer"
          title="重新跟读发音"
        >
          <RotateCcw className="size-3" />
          <span>重读</span>
        </button>
      </div>
    )
  }

  // 前置发音阶段：固定高度紧凑面板，与拼写槽位严格等高，避免切换或提示出现时页面跳动
  return (
    <div className="w-full max-w-xl mx-auto h-[116px] xl:h-[124px] rounded-xl border border-border/80 bg-card/60 px-4 py-2.5 backdrop-blur-sm select-none flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-medium shrink-0">
            1. 跟读发音
          </span>
          <span className="truncate">读出单词获得评分，随后进入拼写</span>
        </div>

        <button
          type="button"
          onClick={() => {
            stopActiveCapture()
            onSkipPronunciation()
          }}
          className="h-6 px-2 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          title="跳过发音，切换为仅拼写 (Enter)"
        >
          <span>跳过发音</span>
          <SkipForward className="size-3.5" />
        </button>
      </div>

      {/* 中央麦克风主按钮 */}
      <div className="flex items-center justify-center gap-2.5">
        <button
          type="button"
          disabled={phase === 'scoring'}
          onClick={handleToggleRecord}
          className={`relative h-9 xl:h-10 px-5 rounded-full font-medium text-xs sm:text-sm inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
            phase === 'recording'
              ? 'bg-destructive text-white shadow-[0_0_20px_-4px_rgba(239,68,68,0.65)]'
              : 'bg-primary text-primary-foreground hover:bg-primary/90'
          }`}
          style={
            phase === 'recording'
              ? { transform: `scale(${1 + Math.min(0.06, micLevel * 0.2)})` }
              : undefined
          }
        >
          {phase === 'scoring' ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              <span>正在评分…</span>
            </>
          ) : phase === 'recording' ? (
            <>
              <Square className="size-3 fill-current" />
              <span>正在聆听… 点击结束</span>
            </>
          ) : (
            <>
              <Mic className="size-3.5" />
              <span>{result ? '再读一次' : '点击跟读 (Space)'}</span>
            </>
          )}
        </button>

        {result && (
          <button
            type="button"
            onClick={() => {
              clearTimers()
              onProceedToSpell()
            }}
            className="h-9 xl:h-10 px-3.5 rounded-full border border-border text-xs sm:text-sm text-foreground hover:bg-muted inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>开始拼写 →</span>
          </button>
        )}
      </div>

      {/* 固定高度反馈行：避免出现分数或错误提示时撑高卡片 */}
      <div className="h-5 shrink-0 flex items-center justify-center gap-2 text-xs overflow-hidden">
        {result ? (
          <>
            <span className={`px-2 py-px rounded-full border font-semibold tabular-nums shrink-0 ${scoreToneClass}`}>
              {result.score} 分
            </span>
            <span className="text-foreground/90 truncate">{result.feedback}</span>
            {!hideWordText &&
              result.recognizedWord &&
              result.recognizedWord !== word.name.toLowerCase() &&
              !result.isHomophoneMatch && (
                <span className="text-muted-foreground truncate hidden sm:inline">
                  （识别为 <span className="font-serif text-foreground">{result.recognizedWord}</span>
                  {result.recognizedPhonetic ? ` ${result.recognizedPhonetic}` : ''}）
                </span>
              )}
            {userAudioUrl && (
              <button
                type="button"
                onClick={playUserRecording}
                className="px-1.5 py-px rounded bg-muted hover:bg-muted/80 text-foreground inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Play className="size-3" />
                <span>回放</span>
              </button>
            )}
          </>
        ) : error ? (
          <span className="flex items-center gap-1.5 text-amber-400 truncate">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="truncate">{error}</span>
          </span>
        ) : (
          <span className="text-muted-foreground/60">按 Space 录音，按 Enter 直接跳过</span>
        )}
      </div>
    </div>
  )
}
