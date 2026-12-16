/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { createEncryptedFieldsStorage } from '@/lib/localSecret'
import {
  getScenario,
  type CorrectionMode,
  type SpeakingCorrection,
  type SpeakingLevel,
  type SpeakingVocab,
  type SpeakingVoiceId,
} from '@/lib/speaking/scenarios'
import {
  normalizeTtsConfig,
  SPEAKING_TTS_DEFAULT,
  isChatModelReady,
  isTtsReady,
  type CloudTtsProvider,
  type DoubaoTtsConfig,
  type QwenTtsConfig,
  type SpeakingTtsConfig,
} from '@/lib/speaking/ttsConfig'
import {
  isAsrReady,
  normalizeAsrConfig,
  SPEAKING_ASR_DEFAULT,
  transcribeSpeech,
  type DoubaoAsrConfig,
  type SpeakingAsrConfig,
} from '@/lib/speaking/asrConfig'
import { isRecordingSupported, startVoiceRecording, type VoiceRecording } from '@/lib/speaking/recorder'
import {
  requestSpeakingOpening,
  requestSpeakingTurn,
  translateReplyToChinese,
  type SpeakingHistoryItem,
} from '@/lib/speaking/chatEngine'
import { speakSentences, stopSpeaking, unlockAudioPlayback } from '@/lib/speaking/speechPlayer'
import { isSpeechRecognitionSupported, startSpeechCapture, type SpeechCapture } from '@/lib/speaking/speechRecognition'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import type { AiClientConfig } from '@/lib/aiClient'

export type SpeakingWindowMode = 'expanded' | 'mini'
export type SpeakingSubtitleMode = 'en' | 'bi' | 'off'
export type SpeakingView = 'setup' | 'chat' | 'summary'
export type SpeakingPhase = 'idle' | 'preparing' | 'listening' | 'recognizing' | 'thinking' | 'speaking'
export type SpeakingTalkMode = 'auto' | 'hold'

export interface SpeakingMessage {
  id: string
  role: 'ai' | 'user'
  /** AI 消息按句存，便于逐句朗读高亮；用户消息只有一句 */
  sentences: string[]
  zh: string
  /** 模型没给中文、正在单独补翻译 */
  zhPending?: boolean
  correction?: SpeakingCorrection
  vocab?: SpeakingVocab[]
}

/** 悬浮窗以左下角为锚点定位（默认紧贴左侧边栏右侧），切换形态时左下角保持不动 */
export interface SpeakingAnchor {
  left: number
  bottom: number
}

export const PHASE_LABEL: Record<SpeakingPhase, string> = {
  idle: '点击开始对话',
  preparing: '正在创建对话场景…',
  listening: '正在聆听，说完自动发送',
  recognizing: '识别中…',
  thinking: '思考中…',
  speaking: '正在朗读',
}

export const EXPANDED_MIN = { w: 420, h: 480 }
export const EXPANDED_DEFAULT = { w: 680, h: 700 }
const MIN_PRESS_MS = 350
/** 创建对话场景的最短过渡时长，避免模型秒回时切换过快 */
const MIN_PREPARE_MS = 2000
/** 动态生成开场白的超时上限，超时后自动降级为默认开场白 */
const OPENING_TIMEOUT_MS = 15000

interface SpeakingState {
  isOpen: boolean
  mode: SpeakingWindowMode
  /** null 表示默认居中显示，用户拖拽后记录具体坐标 */
  anchor: SpeakingAnchor | null
  size: { w: number; h: number }

  view: SpeakingView
  subtitle: SpeakingSubtitleMode
  scenarioId: string
  customTopic: string
  level: SpeakingLevel
  voice: SpeakingVoiceId
  speed: number
  correction: CorrectionMode
  /** 语音合成（TTS）配置：只负责文本转音频，对话模型沿用 AI 对话那套；只存本机 */
  tts: SpeakingTtsConfig
  /** 语音识别（ASR）配置：把用户说的话转成文本，同样只存本机 */
  asr: SpeakingAsrConfig
  /** 对话收音方式：auto = 点击开始自然连续对话；hold = 按住说话 */
  talkMode: SpeakingTalkMode
  /** 连续对话是否处于开启中（AI 播完会自动开麦） */
  conversationActive: boolean
  /** 实时麦克风音量 0~1 */
  micLevel: number
  /** 说完停顿后自动发送的倒计时进度 0~1 */
  silenceProgress: number
  /** 本轮收音是否已检测到开口说话 */
  hasSpoken: boolean

  messages: SpeakingMessage[]
  /** 字幕关闭时，用户点开查看过的消息 */
  revealedIds: string[]
  phase: SpeakingPhase
  /** 正在朗读的消息与句子下标，用于高亮 */
  speakingMsgId: string | null
  speakingSentence: number
  /** 语音识别的临时结果，松手后会被最终文本替换 */
  interim: string
  startedAt: number | null
  endedAt: number | null
  turnIndex: number
  savedVocab: string[]
  notice: string | null

  open: () => void
  close: () => void
  toggle: () => void
  setMode: (mode: SpeakingWindowMode) => void
  setAnchor: (anchor: SpeakingAnchor | null) => void
  setSize: (size: { w: number; h: number }) => void
  /** 位置与尺寸一次写入：从左侧/底部边缘缩放时锚点会跟着动，分两次 set 会闪一帧 */
  setBox: (box: { left: number; bottom: number; w: number; h: number }) => void
  setSubtitle: (s: SpeakingSubtitleMode) => void
  setScenario: (id: string) => void
  setCustomTopic: (t: string) => void
  setLevel: (l: SpeakingLevel) => void
  setVoice: (v: SpeakingVoiceId) => void
  setSpeed: (s: number) => void
  setCorrection: (c: CorrectionMode) => void
  setTts: (partial: Partial<SpeakingTtsConfig>) => void
  updateDoubao: (partial: Partial<DoubaoTtsConfig>) => void
  updateQwen: (partial: Partial<QwenTtsConfig>) => void
  setTtsVoice: (provider: CloudTtsProvider, slot: SpeakingVoiceId, voiceType: string) => void
  clearTtsCredentials: (provider: CloudTtsProvider) => void
  resetTts: () => void
  setAsrProvider: (provider: SpeakingAsrConfig['provider']) => void
  updateDoubaoAsr: (partial: Partial<DoubaoAsrConfig>) => void
  resetAsr: () => void
  setTalkMode: (mode: SpeakingTalkMode) => void
  toggleReveal: (id: string) => void

  startSession: () => void
  pressMic: () => void
  releaseMic: () => void
  toggleAutoMic: () => void
  submitCurrentListening: () => void
  stopAutoConversation: () => void
  sendText: (text: string) => void
  replay: (msgId: string, slow?: boolean) => void
  endSession: () => void
  backToSetup: () => void
  saveVocab: (words: string[]) => void
}

let pressStartedAt = 0
let activeCapture: SpeechCapture | null = null
let activeRecording: VoiceRecording | null = null
let activeAbort: AbortController | null = null
let noticeTimer: ReturnType<typeof setTimeout> | null = null
let autoListenTimer: ReturnType<typeof setTimeout> | null = null
/** 补翻译跟随会话而不是单轮：朗读、重播、下一轮开口都会推进 turnSeq，但译文仍然属于那条消息 */
let translateAbort: AbortController | null = null
let turnSeq = 0

const uid = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

export const useSpeakingStore = create<SpeakingState>()(
  persist(
    (set, get) => {
      /** 提示信息，autoClearMs 后自动消失（同一条才会清，避免覆盖更新的提示） */
      const setNotice = (message: string | null, autoClearMs?: number) => {
        if (noticeTimer) {
          clearTimeout(noticeTimer)
          noticeTimer = null
        }
        set({ notice: message })
        if (message && autoClearMs) {
          noticeTimer = setTimeout(() => {
            set((s) => (s.notice === message ? { notice: null } : {}))
          }, autoClearMs)
        }
      }

      /** 打断正在进行的朗读与请求，用于用户重新开口或离开对话 */
      const interrupt = () => {
        turnSeq += 1
        if (autoListenTimer) {
          clearTimeout(autoListenTimer)
          autoListenTimer = null
        }
        if (activeAbort) {
          activeAbort.abort()
          activeAbort = null
        }
        if (activeCapture) {
          activeCapture.abort()
          activeCapture = null
        }
        if (activeRecording) {
          activeRecording.abort()
          activeRecording = null
        }
        stopSpeaking()
        set({ micLevel: 0, silenceProgress: 0, hasSpoken: false })
      }

      const resetTranslations = () => {
        translateAbort?.abort()
        translateAbort = null
      }

      const patchMessage = (id: string, patch: Partial<SpeakingMessage>) =>
        set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))

      /** 停止当前收音并识别发送；autoMode 下若未录到有效语音则按情况休眠或继续等待 */
      const submitListening = (options: { minPressCheck?: boolean } = {}) => {
        if (get().phase !== 'listening') return
        const recording = activeRecording
        const capture = activeCapture
        activeRecording = null
        activeCapture = null

        if (options.minPressCheck && Date.now() - pressStartedAt < MIN_PRESS_MS) {
          recording?.abort()
          capture?.abort()
          set({ phase: 'idle', interim: '', micLevel: 0, silenceProgress: 0, hasSpoken: false })
          setNotice('说话时间太短，请按住麦克风说完再松开', 2600)
          return
        }

        const resumeIfAuto = () => {
          const st = get()
          if (st.conversationActive && st.talkMode === 'auto' && st.view === 'chat' && st.isOpen) {
            autoListenTimer = setTimeout(() => {
              autoListenTimer = null
              const curr = get()
              if (curr.conversationActive && curr.talkMode === 'auto' && curr.phase === 'idle' && curr.view === 'chat' && curr.isOpen) {
                startListeningInternal(true)
              }
            }, 240)
          }
        }

        if (recording) {
          set({ phase: 'recognizing', interim: '', micLevel: 0, silenceProgress: 0, hasSpoken: false })
          void (async () => {
            try {
              const { blob, durationMs, peak } = await recording.stop()
              if (get().phase !== 'recognizing') return
              if (blob.size === 0 || durationMs < 300) {
                set({ phase: 'idle' })
                setNotice('没有录到声音，请靠近麦克风再说一次', 4000)
                resumeIfAuto()
                return
              }
              if (peak < 0.01) {
                set({ phase: 'idle' })
                setNotice('麦克风里几乎没有声音，请检查输入设备或靠近一点', 4000)
                resumeIfAuto()
                return
              }

              const snapshot = get()
              const { text } = await transcribeSpeech(snapshot.asr, snapshot.tts, { audio: blob })
              if (get().phase !== 'recognizing') return

              if (!text) {
                set({ phase: 'idle' })
                setNotice('没有识别到内容，请再说一次', 4000)
                resumeIfAuto()
                return
              }

              void runTurn(text)
            } catch (err) {
              if (get().phase !== 'recognizing') return
              set({ phase: 'idle', interim: '', conversationActive: false })
              setNotice(err instanceof Error ? err.message : '语音识别失败，请改用文字输入', 8000)
            }
          })()
          return
        }

        if (!capture) {
          set({ phase: 'idle', interim: '', micLevel: 0, silenceProgress: 0, hasSpoken: false })
          setNotice('麦克风没有启动，请重试或改用文字输入', 5000)
          return
        }

        set({ phase: 'recognizing', micLevel: 0, silenceProgress: 0, hasSpoken: false })
        capture.stop()

        void capture.result.then(({ transcript, error }) => {
          if (get().phase !== 'recognizing') return
          const text = transcript.trim()
          if (!text) {
            set({ phase: 'idle', interim: '' })
            setNotice(error ?? '没有识别到内容，请再说一次', 4000)
            resumeIfAuto()
            return
          }
          void runTurn(text)
        })
      }

      /** 启动收音（支持按住模式与自然连续对话 VAD 自动判停） */
      const startListeningInternal = (isAuto: boolean) => {
        const { phase, asr, tts } = get()
        if (phase === 'preparing' || phase === 'recognizing' || phase === 'thinking') return

        interrupt()
        pressStartedAt = Date.now()
        set({
          phase: 'listening',
          speakingMsgId: null,
          speakingSentence: 0,
          interim: '',
          notice: null,
          micLevel: 0,
          silenceProgress: 0,
          hasSpoken: false,
        })
        unlockAudioPlayback()

        if (asr.provider === 'doubao') {
          const readiness = isAsrReady(asr, tts)
          if (!readiness.ready) {
            set({ phase: 'idle', conversationActive: false })
            setNotice(`${readiness.reason ?? '语音识别未配置'}。可在「设置 → 语音配置」里配置，或先用文字输入。`, 7000)
            return
          }
          if (!isRecordingSupported()) {
            set({ phase: 'idle', conversationActive: false })
            setNotice('当前浏览器不支持录音，请改用文字输入', 6000)
            return
          }

          activeRecording = startVoiceRecording(
            isAuto
              ? {
                  silenceMs: 1800,
                  idleMs: 15000,
                  onLevel: (level) => {
                    if (get().phase === 'listening') set({ micLevel: level })
                  },
                  onSpeechStart: () => {
                    if (get().phase === 'listening') set({ hasSpoken: true })
                  },
                  onSilenceProgress: (progress) => {
                    if (get().phase === 'listening') set({ silenceProgress: progress })
                  },
                  onSilenceTimeout: () => {
                    if (get().phase === 'listening') submitListening()
                  },
                  onIdleTimeout: () => {
                    if (get().phase === 'listening') {
                      interrupt()
                      set({ phase: 'idle', conversationActive: false })
                      setNotice('暂未听到说话，已暂停收音，点击麦克风即可继续对话', 4500)
                    }
                  },
                }
              : {
                  onLevel: (level) => {
                    if (get().phase === 'listening') set({ micLevel: level })
                  },
                }
          )
          return
        }

        if (!isSpeechRecognitionSupported()) {
          set({ phase: 'idle', conversationActive: false })
          setNotice('当前浏览器不支持语音识别，请点键盘图标用文字输入。', 6000)
          return
        }

        let browserIdleTimer: ReturnType<typeof setTimeout> | null = null
        let browserSilenceTimer: ReturnType<typeof setTimeout> | null = null
        const clearBrowserTimers = () => {
          if (browserIdleTimer) {
            clearTimeout(browserIdleTimer)
            browserIdleTimer = null
          }
          if (browserSilenceTimer) {
            clearTimeout(browserSilenceTimer)
            browserSilenceTimer = null
          }
        }

        const capture = startSpeechCapture({
          lang: get().voice.startsWith('uk') ? 'en-GB' : 'en-US',
          onInterim: (text) => {
            if (get().phase !== 'listening') return
            set({ interim: text, hasSpoken: Boolean(text.trim()), micLevel: text.trim() ? 0.45 : 0.1 })
            if (isAuto && text.trim()) {
              clearBrowserTimers()
              browserSilenceTimer = setTimeout(() => {
                if (get().phase === 'listening') submitListening()
              }, 1800)
            }
          },
        })
        activeCapture = capture

        if (isAuto) {
          browserIdleTimer = setTimeout(() => {
            clearBrowserTimers()
            if (get().phase === 'listening' && !get().hasSpoken) {
              interrupt()
              set({ phase: 'idle', conversationActive: false })
              setNotice('暂未听到说话，已暂停收音，点击麦克风即可继续对话', 4500)
            }
          }, 15000)

          void capture.result.then((res) => {
            clearBrowserTimers()
            // 浏览器自身识别自动断句结束（非外部调用 stop/abort）
            if (activeCapture === capture && get().phase === 'listening') {
              activeCapture = null
              const text = res.transcript.trim()
              if (text) {
                set({ micLevel: 0, silenceProgress: 0, hasSpoken: false, interim: '' })
                void runTurn(text)
              } else {
                set({ phase: 'idle', conversationActive: false, interim: '' })
                if (res.error) setNotice(res.error, 4500)
              }
            }
          })
        }
      }

      /** 模型漏给中文时单独补一次翻译；失败只影响双语字幕第二行 */
      const fillTranslation = async (msg: SpeakingMessage, aiConfig: AiClientConfig) => {
        if (!translateAbort) translateAbort = new AbortController()
        const signal = translateAbort.signal
        patchMessage(msg.id, { zhPending: true })
        let zh = ''
        try {
          zh = await translateReplyToChinese(aiConfig, msg.sentences, signal)
        } catch {
          // 忽略：最多只显示英文
        }
        if (signal.aborted) return
        patchMessage(msg.id, { zh, zhPending: false })
      }

      /** 真实朗读一条 AI 消息：逐句合成、逐句播放，句间不等待 */
      const playMessage = async (msg: SpeakingMessage, speed = get().speed) => {
        const { tts, voice } = get()
        const readiness = isTtsReady(tts, voice)
        if (!readiness.ready) {
          set({ phase: 'idle', speakingMsgId: null, speakingSentence: 0, interim: '' })
          setNotice(`${readiness.reason ?? '语音合成未配置'}，当前只显示文字。可在「设置 → 语音合成」里配置。`, 7000)
          return
        }

        const myTurn = (turnSeq += 1)
        set({ phase: 'speaking', speakingMsgId: msg.id, speakingSentence: 0, interim: '' })

        try {
          await speakSentences({
            tts,
            voice,
            speed,
            sentences: msg.sentences,
            onSentenceStart: (index) => {
              if (myTurn !== turnSeq) return
              set({ speakingSentence: index })
            },
            onSentenceError: (_index, message) => {
              if (myTurn !== turnSeq) return
              setNotice(`朗读中断：${message}`, 6000)
            },
          })
        } catch (err) {
          if (myTurn === turnSeq) {
            setNotice(err instanceof Error ? err.message : '语音合成失败', 7000)
          }
        } finally {
          if (myTurn === turnSeq) {
            set({ phase: 'idle', speakingMsgId: null, speakingSentence: 0 })
            // 连续对话开启时，AI 说完后短延迟自动开始收音（避免录到扬声器尾音）
            const st = get()
            if (st.conversationActive && st.talkMode === 'auto' && st.view === 'chat' && st.isOpen) {
              if (autoListenTimer) clearTimeout(autoListenTimer)
              autoListenTimer = setTimeout(() => {
                autoListenTimer = null
                const curr = get()
                if (curr.conversationActive && curr.talkMode === 'auto' && curr.phase === 'idle' && curr.view === 'chat' && curr.isOpen) {
                  startListeningInternal(true)
                }
              }, 160)
            }
          }
        }
      }

      /** 一轮对话：追加用户消息 → 请求模型 → 显示回复 → 朗读 */
      const runTurn = async (userText: string) => {
        const snapshot = get()
        const aiConfig = useAiAssistantStore.getState().aiConfig
        const chatReady = isChatModelReady(aiConfig)
        if (!chatReady.ready) {
          set({ phase: 'idle' })
          setNotice(`${chatReady.reason ?? '对话模型未配置'}，请先在「设置 → AI 模型配置」里完成配置。`, 7000)
          return
        }

        const history: SpeakingHistoryItem[] = snapshot.messages.map((m) => ({
          role: m.role,
          text: m.sentences.join(' '),
          zh: m.zh,
        }))

        const userMsg: SpeakingMessage = {
          id: uid('user'),
          role: 'user',
          sentences: [userText],
          zh: '',
        }

        interrupt()
        const myTurn = turnSeq
        const abort = new AbortController()
        activeAbort = abort

        set((s) => ({
          messages: [...s.messages, userMsg],
          phase: 'thinking',
          notice: null,
          interim: '',
        }))

        try {
          const reply = await requestSpeakingTurn(
            aiConfig,
            {
              scenario: getScenario(snapshot.scenarioId),
              customTopic: snapshot.customTopic,
              level: snapshot.level,
              correction: snapshot.correction,
              history,
              userText,
            },
            abort.signal
          )

          if (abort.signal.aborted || myTurn !== turnSeq) return

          const aiMsg: SpeakingMessage = {
            id: uid('ai'),
            role: 'ai',
            sentences: reply.sentences,
            zh: reply.zh,
            vocab: reply.vocab,
          }

          set((s) => ({
            messages: s.messages.map((m) =>
              m.id === userMsg.id && reply.correction ? { ...m, correction: reply.correction } : m
            ),
          }))
          set((s) => ({
            messages: [...s.messages, aiMsg],
            turnIndex: s.turnIndex + 1,
            endedAt: null,
          }))

          // 与朗读并行，不拖慢开口
          if (!aiMsg.zh) void fillTranslation(aiMsg, aiConfig)

          await playMessage(aiMsg)
        } catch (err) {
          if (abort.signal.aborted || myTurn !== turnSeq) return
          set({ phase: 'idle' })
          setNotice(err instanceof Error ? err.message : '对话请求失败，请稍后重试', 7000)
        } finally {
          if (activeAbort === abort) activeAbort = null
        }
      }

      return {
        isOpen: false,
        mode: 'expanded',
        anchor: null,
        size: EXPANDED_DEFAULT,

        view: 'setup',
        subtitle: 'en',
        scenarioId: 'cafe',
        customTopic: '',
        level: 'B1',
        voice: 'us-female',
        speed: 1,
        correction: 'live',
        tts: SPEAKING_TTS_DEFAULT,
        asr: SPEAKING_ASR_DEFAULT,
        talkMode: 'auto',
        conversationActive: false,
        micLevel: 0,
        silenceProgress: 0,
        hasSpoken: false,

        messages: [],
        revealedIds: [],
        phase: 'idle',
        speakingMsgId: null,
        speakingSentence: 0,
        interim: '',
        startedAt: null,
        endedAt: null,
        turnIndex: 0,
        savedVocab: [],
        notice: null,

        open: () =>
          set((st) => ({
            isOpen: true,
            mode: 'expanded',
            anchor: st.isOpen ? st.anchor : null,
          })),
        close: () => {
          interrupt()
          setNotice(null)
          set({ isOpen: false, conversationActive: false, phase: 'idle', speakingMsgId: null, speakingSentence: 0, interim: '' })
        },
        toggle: () => (get().isOpen ? get().close() : get().open()),
        setMode: (mode) => set({ mode }),
        setAnchor: (anchor) => set({ anchor }),
        setSize: (size) => set({ size }),
        setBox: ({ left, bottom, w, h }) => set({ anchor: { left, bottom }, size: { w, h } }),
        setSubtitle: (subtitle) => set({ subtitle }),
        setScenario: (scenarioId) => set({ scenarioId, customTopic: '' }),
        setCustomTopic: (customTopic) => set({ customTopic }),
        setLevel: (level) => set({ level }),
        setVoice: (voice) => set({ voice }),
        setSpeed: (speed) => set({ speed }),
        setCorrection: (correction) => set({ correction }),
        setTts: (partial) => set((st) => ({ tts: { ...st.tts, ...partial } })),
        updateDoubao: (partial) =>
          set((st) => ({
            tts: {
              ...st.tts,
              doubao: { ...st.tts.doubao, ...partial },
            },
          })),
        updateQwen: (partial) =>
          set((st) => ({
            tts: {
              ...st.tts,
              qwen: { ...st.tts.qwen, ...partial },
            },
          })),
        setTtsVoice: (provider, slot, voiceType) =>
          set((st) => ({
            tts: {
              ...st.tts,
              [provider]: {
                ...st.tts[provider],
                voices: { ...st.tts[provider].voices, [slot]: voiceType },
              },
            },
          })),
        clearTtsCredentials: (provider) =>
          set((st) => ({
            tts: {
              ...st.tts,
              [provider]:
                provider === 'doubao'
                  ? { ...st.tts.doubao, apiKey: '', appId: '', accessToken: '' }
                  : { ...st.tts.qwen, apiKey: '' },
            },
          })),
        resetTts: () => set({ tts: SPEAKING_TTS_DEFAULT }),
        setAsrProvider: (provider) => set((st) => ({ asr: { ...st.asr, provider } })),
        updateDoubaoAsr: (partial) =>
          set((st) => ({
            asr: {
              ...st.asr,
              doubao: { ...st.asr.doubao, ...partial },
            },
          })),
        resetAsr: () => set({ asr: SPEAKING_ASR_DEFAULT }),
        setTalkMode: (talkMode) => {
          if (get().phase === 'preparing') {
            set({ talkMode })
            return
          }
          interrupt()
          set({ talkMode, conversationActive: false, phase: 'idle', interim: '' })
        },
        toggleReveal: (id) =>
          set((st) => ({
            revealedIds: st.revealedIds.includes(id)
              ? st.revealedIds.filter((x) => x !== id)
              : [...st.revealedIds, id],
          })),

        startSession: () => {
          interrupt()
          resetTranslations()
          unlockAudioPlayback()

          const snapshot = get()
          const sc = getScenario(snapshot.scenarioId)
          const topic = snapshot.customTopic.trim()
          const aiConfig = useAiAssistantStore.getState().aiConfig
          const chatReady = isChatModelReady(aiConfig)

          const myTurn = turnSeq
          const startedAt = Date.now()
          const abort = new AbortController()
          activeAbort = abort

          set({
            view: 'chat',
            messages: [],
            revealedIds: [],
            turnIndex: 0,
            startedAt,
            endedAt: null,
            savedVocab: [],
            phase: 'preparing',
            interim: '',
            notice: null,
            conversationActive: false,
          })

          const waitMinDelay = () => {
            const remain = MIN_PREPARE_MS - (Date.now() - startedAt)
            if (remain <= 0 || abort.signal.aborted) return Promise.resolve()
            return new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, remain)
              abort.signal.addEventListener(
                'abort',
                () => {
                  clearTimeout(timer)
                  resolve()
                },
                { once: true }
              )
            })
          }

          const buildFallbackGreeting = (): SpeakingMessage => {
            const englishTopic = topic && /^[\x20-\x7E]+$/.test(topic) ? topic : null
            return {
              id: uid('ai'),
              role: 'ai',
              sentences: topic
                ? [
                    englishTopic
                      ? `Hi! I'm glad we can chat about ${englishTopic} today.`
                      : `Hi! I'm glad we can chat about your topic today.`,
                    'Where would you like to start?',
                  ]
                : sc.greeting,
              zh: topic ? `你好！很高兴今天和你聊聊「${topic}」，你想从哪里开始呢？` : sc.greetingZh,
            }
          }

          void (async () => {
            let greet: SpeakingMessage | null = null
            let fallbackNotice: string | null = null

            if (chatReady.ready) {
              const reqAbort = new AbortController()
              let timedOut = false
              const onParentAbort = () => reqAbort.abort()
              abort.signal.addEventListener('abort', onParentAbort, { once: true })
              const timeoutTimer = setTimeout(() => {
                timedOut = true
                reqAbort.abort()
              }, OPENING_TIMEOUT_MS)

              try {
                const reply = await requestSpeakingOpening(
                  aiConfig,
                  {
                    scenario: sc,
                    customTopic: topic,
                    level: snapshot.level,
                    correction: snapshot.correction,
                  },
                  reqAbort.signal
                )
                if (!abort.signal.aborted && myTurn === turnSeq) {
                  greet = {
                    id: uid('ai'),
                    role: 'ai',
                    sentences: reply.sentences,
                    zh: reply.zh,
                    vocab: reply.vocab,
                  }
                }
              } catch {
                if (!abort.signal.aborted && myTurn === turnSeq) {
                  fallbackNotice = timedOut
                    ? '创建开场白超时，已切换为默认开场白'
                    : '开场白生成失败，已切换为默认开场白'
                }
              } finally {
                clearTimeout(timeoutTimer)
                abort.signal.removeEventListener('abort', onParentAbort)
              }
            }

            await waitMinDelay()
            if (activeAbort === abort) activeAbort = null
            if (abort.signal.aborted || myTurn !== turnSeq) return

            const finalGreet = greet ?? buildFallbackGreeting()
            set({ messages: [finalGreet] })
            if (fallbackNotice) setNotice(fallbackNotice, 4500)
            if (!finalGreet.zh && chatReady.ready) void fillTranslation(finalGreet, aiConfig)

            await playMessage(finalGreet)
          })()
        },

        pressMic: () => startListeningInternal(false),

        releaseMic: () => submitListening({ minPressCheck: true }),

        toggleAutoMic: () => {
          const { phase, conversationActive, hasSpoken } = get()
          if (phase === 'preparing' || phase === 'recognizing' || phase === 'thinking') return

          // 正在收音时：已开口则立即发送当前句；未开口则暂停连续对话
          if (phase === 'listening') {
            if (hasSpoken) {
              submitListening()
            } else {
              interrupt()
              set({ phase: 'idle', conversationActive: false, interim: '' })
            }
            return
          }

          // AI 正在朗读时点一下：立即打断 AI 并直接开始听我说
          if (phase === 'speaking') {
            set({ conversationActive: true })
            startListeningInternal(true)
            return
          }

          // 空闲态点击：开启连续对话并立即开始收音
          if (!conversationActive) {
            set({ conversationActive: true })
          }
          startListeningInternal(true)
        },

        submitCurrentListening: () => {
          if (get().phase === 'listening') submitListening()
        },

        stopAutoConversation: () => {
          interrupt()
          set({ phase: 'idle', conversationActive: false, interim: '' })
        },

        sendText: (text) => {
          const t = text.trim()
          const { phase } = get()
          if (!t || phase === 'preparing' || phase === 'recognizing' || phase === 'thinking') return
          void runTurn(t)
        },

        replay: (msgId, slow) => {
          const msg = get().messages.find((m) => m.id === msgId)
          if (!msg || get().phase === 'listening' || get().phase === 'preparing') return
          const speed = slow ? Math.max(0.5, get().speed * 0.75) : get().speed
          void playMessage(msg, speed)
        },

        endSession: () => {
          interrupt()
          set({ view: 'summary', conversationActive: false, phase: 'idle', speakingMsgId: null, speakingSentence: 0, endedAt: Date.now(), mode: 'expanded' })
        },

        backToSetup: () => {
          interrupt()
          resetTranslations()
          set({ view: 'setup', conversationActive: false, messages: [], phase: 'idle', startedAt: null, endedAt: null, interim: '' })
        },

        saveVocab: (words) => set((st) => ({ savedVocab: Array.from(new Set([...st.savedVocab, ...words])) })),
      }
    },
    {
      name: 'lingualoop_speaking_v3',
      storage: createJSONStorage(() =>
        createEncryptedFieldsStorage([
          ['tts', 'doubao', 'apiKey'],
          ['tts', 'doubao', 'accessToken'],
          ['tts', 'qwen', 'apiKey'],
          ['asr', 'doubao', 'apiKey'],
          ['asr', 'doubao', 'accessToken'],
        ])
      ),
      partialize: (st) => ({
        mode: st.mode,
        size: st.size,
        subtitle: st.subtitle,
        scenarioId: st.scenarioId,
        level: st.level,
        voice: st.voice,
        speed: st.speed,
        correction: st.correction,
        tts: st.tts,
        asr: st.asr,
        talkMode: st.talkMode,
      }),
      // 老版本存档里没有 tts / asr / 新增字段时，用默认值补齐，避免 undefined 进入请求体
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SpeakingState>
        return {
          ...current,
          ...saved,
          tts: normalizeTtsConfig(saved.tts),
          asr: normalizeAsrConfig(saved.asr),
        }
      },
    }
  )
)
