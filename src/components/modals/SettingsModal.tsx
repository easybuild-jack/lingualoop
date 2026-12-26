'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  X,
  Volume2,
  Mic,
  GraduationCap,
  Keyboard,
  RotateCcw,
  Palette,
  Check,
  Link2,
  Bot,
  Eye,
  EyeOff,
  Activity,
  ExternalLink,
  Loader2,
  Database,
  RefreshCw,
  BookOpen,
  CheckCircle,
  AudioLines,
  SlidersHorizontal,
  CloudUpload,
  PanelLeft,
  PanelBottom,
} from 'lucide-react'
import { db } from '@/db'
import { DICT_CACHE_VERSION_KEY } from '@/core/offlineDictionaryInitializer'
import { useWorkspaceStore, type SettingsTabId } from '@/store/useWorkspaceStore'
import { CloudSyncPanel } from '@/components/settings/CloudSyncPanel'
import {
  useAiAssistantStore,
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_CONFIG,
} from '@/store/useAiAssistantStore'
import { testAiConnection } from '@/lib/aiClient'
import { MECHANICAL_SWITCHES, audioEngine } from '@/core/audioEngine'
import { SHORTCUT_DEFINITIONS, eventToShortcutString, formatShortcutDisplay } from '@/lib/shortcuts'
import { SKINS } from '@/lib/skins'
import type { ShortcutConfig } from '@/types'
import { SpeakingTtsPanel } from './settings/SpeakingTtsPanel'
import { ObjectStoragePanel } from './settings/ObjectStoragePanel'

type SettingsTab = SettingsTabId

const RECOMMENDED_MODELS: Record<string, string[]> = {
  deepseek: ['deepseek-flash', 'deepseek-v4-pro'],
  doubao: ['doubao-seed-2-1-pro', 'doubao-seed-2-1-lite', 'doubao-seed-1-6-flash'],
  openai: ['gpt-5-mini', 'gpt-5', 'gpt-4.1'],
  qwen: ['qwen-plus', 'qwen-flash', 'qwen4-max'],
}

export function SettingsModal() {
  const router = useRouter()
  const {
    isSettingsModalOpen,
    setSettingsModalOpen,
    settingsInitialTab,
    keySoundPack,
    setKeySoundPack,
    keySoundVolume,
    setKeySoundVolume,
    isKeySoundEnabled,
    toggleKeySound,
    phoneticPreference,
    setPhoneticPreference,
    isPhoneticSoundEnabled,
    togglePhoneticSound,
    phoneticSoundVolume,
    setPhoneticSoundVolume,
    shortcuts,
    setShortcut,
    resetShortcuts,
    skinId,
    setSkinId,
    navLayout,
    setNavLayout,
    dockAutoHide,
    setDockAutoHide,
  } = useWorkspaceStore()

  const [activeTab, setActiveTab] = useState<SettingsTab>('audio')

  // 若通过外部快捷方式或引导指定了初始 Tab，自动切换至对应设置页
  // 放到微任务里更新：effect 体内同步 setState 会触发级联渲染，交给微任务后
  // 同一次渲染周期内完成切换，视觉上与直接设置一致。
  useEffect(() => {
    if (isSettingsModalOpen && settingsInitialTab) {
      queueMicrotask(() => setActiveTab(settingsInitialTab))
    }
  }, [isSettingsModalOpen, settingsInitialTab])
  const [recordingAction, setRecordingAction] = useState<keyof ShortcutConfig | null>(null)

  // AI 大模型配置状态
  const { aiConfig, updateAiConfig, resetAiConfig, setAiProvider } = useAiAssistantStore()
  const [showApiKey, setShowApiKey] = useState(false)
  const [isTestingAi, setIsTestingAi] = useState(false)
  const [aiTestResult, setAiTestResult] = useState<{ success: boolean; latencyMs?: number; error?: string } | null>(null)

  const handleTestAi = async () => {
    if (isTestingAi) return
    setIsTestingAi(true)
    setAiTestResult(null)
    try {
      const res = await testAiConnection(aiConfig)
      setAiTestResult(res)
    } catch (err) {
      setAiTestResult({ success: false, error: (err as Error).message || '网络连接或请求失败' })
    } finally {
      setIsTestingAi(false)
    }
  }

  const currentPreset =
    (!AI_PROVIDER_PRESETS[aiConfig.provider]?.hidden && AI_PROVIDER_PRESETS[aiConfig.provider]) ||
    AI_PROVIDER_PRESETS.deepseek

  // 离线词库状态
  const [offlineWordsCount, setOfflineWordsCount] = useState<number | null>(null)
  const [isLoadingWordCount, setIsLoadingWordCount] = useState(false)

  const refreshWordCount = async () => {
    setIsLoadingWordCount(true)
    try {
      const count = await db.aiWordCache.count()
      setOfflineWordsCount(count)
    } catch (err) {
      console.error('Failed to get cache count:', err)
    } finally {
      setIsLoadingWordCount(false)
    }
  }

  useEffect(() => {
    if (isSettingsModalOpen && activeTab === 'dictionary') {
      // 同上：把计数刷新放到微任务里，避免 effect 体内同步 setState
      queueMicrotask(() => {
        void refreshWordCount()
      })
    }
  }, [isSettingsModalOpen, activeTab])

  const handleRebuildDictionaryCache = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(DICT_CACHE_VERSION_KEY)
      setSettingsModalOpen(false)
      // 离线词库加载器只在单词查询页挂载：本页已挂载则直接触发重跑，
      // 未挂载则跳转到查询页，由该页首次挂载时的版本检测自动启动重建。
      window.dispatchEvent(new Event('lingualoop_rebuild_dict_cache'))
      if (window.location.pathname !== '/dictionary') {
        router.push('/dictionary')
      }
    }
  }

  // 监听录制新快捷键
  useEffect(() => {
    if (!recordingAction) return

    const handleKeyCapture = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()

      // 按 ESC 取消录制
      if (e.key === 'Escape') {
        setRecordingAction(null)
        return
      }

      const keyStr = eventToShortcutString(e)
      if (keyStr) {
        setShortcut(recordingAction, keyStr)
        setRecordingAction(null)
      }
    }

    window.addEventListener('keydown', handleKeyCapture, { capture: true })
    return () => {
      window.removeEventListener('keydown', handleKeyCapture, { capture: true })
    }
  }, [recordingAction, setShortcut])

  if (!isSettingsModalOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="偏好设置"
      className="fixed inset-0 z-[160] flex items-center justify-center p-4 sm:p-6 bg-background/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-5xl xl:max-w-6xl h-[680px] xl:h-[760px] 2xl:h-[820px] max-h-[92vh] min-h-[560px] rounded-xl bg-sidebar border border-border p-6 sm:p-8 shadow-xl text-white flex flex-col overflow-hidden">
        {/* 顶部标题与关闭 */}
        <div className="flex items-center justify-between border-b border-border pb-4 shrink-0">
          <div className="flex items-center gap-3.5">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-white">偏好设置</h2>
              <p className="text-[14px] text-muted-foreground mt-0.5">个性化定制击键音效、外观皮肤、发音、快捷键与 AI 模型</p>
            </div>
          </div>
          <button
            onClick={() => {
              setRecordingAction(null)
              setSettingsModalOpen(false)
            }}
            className="size-8 rounded-md inline-flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-white transition-colors cursor-pointer"
            aria-label="关闭设置"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* 主体两栏布局：左侧导航固定宽度，右侧内容区充分舒展 */}
        <div className="flex gap-7 flex-1 min-h-0 pt-6 pb-2 overflow-hidden">
          {/* 左侧竖向导航 */}
          <div className="w-52 xl:w-56 shrink-0 space-y-0.5 border-r border-border pr-5 h-full overflow-y-auto custom-scrollbar">
            <button
              onClick={() => { setRecordingAction(null); setActiveTab('audio') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'audio' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Volume2 className="size-4 shrink-0" />
              <span>音效设置</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('voice') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'voice' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Mic className="size-4 shrink-0" />
              <span>发音设置</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('appearance') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'appearance' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Palette className="size-4 shrink-0" />
              <span>外观皮肤</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('shortcuts') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'shortcuts' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Keyboard className="size-4 shrink-0" />
              <span>快捷键设置</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('learn') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'learn' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <GraduationCap className="size-4 shrink-0" />
              <span>学习参数</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('ai') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'ai' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Bot className="size-4 shrink-0" />
              <span>模型配置</span>
            </button>

            <button
              onClick={() => {
                setRecordingAction(null)
                if (activeTab !== 'tts' && activeTab !== 'asr') setActiveTab('tts')
              }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'tts' || activeTab === 'asr'
                ? 'bg-primary/10 text-primary font-medium'
                : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <AudioLines className="size-4 shrink-0" />
              <span>语音配置</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('storage') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'storage' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <CloudUpload className="size-4 shrink-0" />
              <span>对象存储</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('sync') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'sync' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Link2 className="size-4 shrink-0" />
              <span>数据同步</span>
            </button>

            <button
              onClick={() => { setRecordingAction(null); setActiveTab('dictionary') }}
              className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-md text-[14px] transition-colors cursor-pointer ${activeTab === 'dictionary' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-white hover:bg-muted'
                }`}
            >
              <Database className="size-4 shrink-0" />
              <span>词库缓存</span>
            </button>
          </div>

          {/* 右侧内容区域：加大字号与排版呼吸感 */}
          <div className="flex-1 min-w-0 h-full overflow-y-auto custom-scrollbar pr-3 pl-1">
            {activeTab === 'audio' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white text-muted-foreground">
                    {MECHANICAL_SWITCHES.length} 款经典机械键盘轴体选择
                  </h3>
                  <label className="flex items-center gap-2.5 text-base font-medium cursor-pointer text-primary">
                    <input
                      type="checkbox"
                      checked={isKeySoundEnabled}
                      onChange={(e) => toggleKeySound(e.target.checked)}
                      className="size-4 accent-primary rounded cursor-pointer"
                    />
                    <span>启用击键音</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {MECHANICAL_SWITCHES.map((sw) => {
                    const isSelected = keySoundPack === sw.id

                    return (
                      <div
                        key={sw.id}
                        onClick={() => {
                          setKeySoundPack(sw.id)
                          audioEngine.playKeySound(sw.id, keySoundVolume)
                        }}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-transparent hover:border-primary/40'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-sm sm:text-sm font-semibold text-white truncate" title={sw.name}>
                            {sw.name}
                          </span>
                          {isSelected && (
                            <div className="size-4 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                              <div className="size-2.5 rounded-full bg-primary" />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-white/5 text-sm text-muted-foreground">
                          <span>{sw.switchType}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              audioEngine.playKeySound(sw.id, keySoundVolume)
                            }}
                            className="text-primary hover:underline flex items-center gap-1 text-sm font-medium cursor-pointer"
                          >
                            试听
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="space-y-3 pt-2">
                  <div className="space-y-2">
                    <div className="flex justify-between text-base text-muted-foreground">
                      <span>按键音量 (Key Sound Volume)</span>
                      <span className="font-mono font-bold text-primary">{Math.round(keySoundVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={keySoundVolume}
                      onChange={(e) => setKeySoundVolume(parseFloat(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'voice' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-muted-foreground">音标口音偏好</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <label className={`p-5 rounded-lg border flex items-start gap-3.5 cursor-pointer transition-all ${phoneticPreference === 'us' ? 'border-primary bg-primary/10' : 'border-border bg-transparent hover:border-primary/40'
                      }`}>
                      <input
                        type="radio"
                        name="accent"
                        value="us"
                        checked={phoneticPreference === 'us'}
                        onChange={() => setPhoneticPreference('us')}
                        className="size-5 mt-0.5 accent-primary cursor-pointer"
                      />
                      <div className="space-y-1.5">
                        <div className="text-sm font-semibold text-white">美式发音 (US - K.K. 音标)</div>
                        <div className="text-sm text-muted-foreground leading-relaxed">美式常用自然拼读规则与当代流行口音</div>
                      </div>
                    </label>

                    <label className={`p-5 rounded-lg border flex items-start gap-3.5 cursor-pointer transition-all ${phoneticPreference === 'uk' ? 'border-primary bg-primary/10' : 'border-border bg-transparent hover:border-primary/40'
                      }`}>
                      <input
                        type="radio"
                        name="accent"
                        value="uk"
                        checked={phoneticPreference === 'uk'}
                        onChange={() => setPhoneticPreference('uk')}
                        className="size-5 mt-0.5 accent-primary cursor-pointer"
                      />
                      <div className="space-y-1.5">
                        <div className="text-sm font-semibold text-white">英式发音 (UK - DJ 音标)</div>
                        <div className="text-sm text-muted-foreground leading-relaxed">标准牛津剑桥英式发音与国际音标呈现</div>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="pt-4 border-t border-border space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        音标键盘真人单音素发音
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        在默写音标页面点选音标符号时，实时播放该音标的标准真人发音
                      </p>
                    </div>
                    <label className="flex items-center gap-2.5 text-base font-medium cursor-pointer text-primary">
                      <input
                        type="checkbox"
                        checked={isPhoneticSoundEnabled}
                        onChange={(e) => togglePhoneticSound(e.target.checked)}
                        className="size-4.5 accent-primary rounded cursor-pointer"
                      />
                      <span>启用音标朗读</span>
                    </label>
                  </div>

                  <div className="space-y-3 rounded-lg border border-border p-5">
                    <div className="flex justify-between items-center text-base text-muted-foreground">
                      <span>音标发音音量 (Phonetic Sound Volume)</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-primary text-base">{Math.round(phoneticSoundVolume * 100)}%</span>
                        <button
                          type="button"
                          onClick={() => audioEngine.playPhoneticSound('iː', phoneticSoundVolume)}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-primary/20 text-sm font-semibold text-primary hover:text-white border border-border transition-all cursor-pointer"
                        >
                          试听 /iː/
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={phoneticSoundVolume}
                      onChange={(e) => setPhoneticSoundVolume(parseFloat(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-muted-foreground">外观皮肤</h3>
                  <span className="text-sm text-muted-foreground/70">选择后立即生效，自动持久化</span>
                </div>

                <p className="text-sm text-muted-foreground leading-relaxed -mt-2">
                  仅切换色彩体系，布局与字体比例保持一致。当前选中：
                  <span className="text-primary font-bold text-base ml-1.5">{SKINS.find((s) => s.id === skinId)?.name ?? '—'}</span>
                </p>

                <div className="grid grid-cols-2 gap-3.5">
                  {SKINS.map((skin) => {
                    const isActive = skin.id === skinId
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => setSkinId(skin.id)}
                        className={`group relative flex flex-col gap-3 p-3.5 rounded-lg text-left transition-all cursor-pointer ${isActive
                          ? 'bg-primary/10 border-2 border-primary'
                          : 'bg-transparent border border-border hover:bg-muted hover:border-white/25'
                          }`}
                      >
                        {/* 配色预览：迷你版应用界面 */}
                        <div
                          className="relative h-22 rounded-xl overflow-hidden border border-border"
                          style={{ background: skin.tokens.background }}
                        >
                          {/* 模拟侧栏 */}
                          <div
                            className="absolute left-0 top-0 bottom-0 w-3.5"
                            style={{ background: skin.tokens.sidebarBg }}
                          />
                          {/* 模拟输入框聚焦光晕 */}
                          <div
                            className="absolute left-7 right-4 bottom-3.5 h-3.5 rounded-md"
                            style={{
                              background: skin.tokens.primary,
                              opacity: 0.18,
                              boxShadow: `0 0 16px ${skin.tokens.primary}`,
                            }}
                          />
                          <div
                            className="absolute left-7 right-4 bottom-4.5 h-2 rounded-md"
                            style={{ background: skin.tokens.primary, opacity: 0.9 }}
                          />
                          {/* 模拟主按钮 */}
                          <div
                            className="absolute right-3 top-3 h-2.5 w-7 rounded"
                            style={{ background: skin.tokens.primary }}
                          />
                        </div>

                        {/* 色块预览行 */}
                        <div className="flex items-center gap-2">
                          <span
                            className="size-4.5 rounded-md border border-border"
                            style={{ background: skin.tokens.background }}
                            aria-hidden
                          />
                          <span
                            className="size-4.5 rounded-md border border-border"
                            style={{ background: skin.tokens.sidebarBg }}
                            aria-hidden
                          />
                          <span
                            className="size-4.5 rounded-md border border-border"
                            style={{ background: skin.tokens.primary }}
                            aria-hidden
                          />
                          <span
                            className="size-4.5 rounded-md border border-border"
                            style={{ background: skin.tokens.primaryHover }}
                            aria-hidden
                          />
                        </div>

                        {/* 文案 */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className={`text-sm font-bold ${isActive ? 'text-primary' : 'text-white'}`}>
                              {skin.name}
                            </div>
                            <div className="text-xs text-muted-foreground line-clamp-2 leading-snug mt-0.5">
                              {skin.tagline}
                            </div>
                          </div>
                          {isActive && (
                            <div className="shrink-0 size-5.5 rounded-full bg-primary text-[#0B0C0E] flex items-center justify-center shadow-sm">
                              <Check className="size-3.5 stroke-[3]" />
                            </div>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>

                <div className="p-5 rounded-xl bg-transparent border border-border text-sm text-muted-foreground leading-relaxed">
                  皮肤会持久化到本地（<code className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">lingualoop-workspace-storage</code>），
                  下次打开仍然生效。头部工具栏的调色板按钮可作为快捷切换入口。
                </div>

                {/* 导航栏布局切换 */}
                <div className="pt-2 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-muted-foreground">导航栏布局</h3>
                    <span className="text-xs text-muted-foreground">
                      当前：{navLayout === 'dock' ? '底部 Dock（macOS 风格）' : '左侧经典菜单'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setNavLayout('sidebar')}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                        navLayout === 'sidebar'
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/40 hover:bg-white/[0.03]'
                      }`}
                    >
                      <span
                        className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
                          navLayout === 'sidebar' ? 'bg-primary text-[#0B0C0E]' : 'bg-white/[0.06] text-muted-foreground'
                        }`}
                      >
                        <PanelLeft className="size-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className={`text-sm font-semibold ${navLayout === 'sidebar' ? 'text-primary' : 'text-white'}`}>
                          左侧经典菜单
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          常驻左侧导航栏，全部功能文字标签一览无余，适合快速定位。
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setNavLayout('dock')}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                        navLayout === 'dock'
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/40 hover:bg-white/[0.03]'
                      }`}
                    >
                      <span
                        className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
                          navLayout === 'dock' ? 'bg-primary text-[#0B0C0E]' : 'bg-white/[0.06] text-muted-foreground'
                        }`}
                      >
                        <PanelBottom className="size-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className={`text-sm font-semibold ${navLayout === 'dock' ? 'text-primary' : 'text-white'}`}>
                          底部 Dock（macOS 风格）
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          高频图标 + 学习工具箱文件夹，带鱼眼放大动效，释放全宽沉浸视野。
                        </p>
                      </div>
                    </button>
                  </div>

                  {navLayout === 'dock' && (
                    <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl border border-border bg-white/[0.02]">
                      <div>
                        <div className="text-sm font-medium text-white">底部 Dock 自动隐藏</div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          开启后平时收起至屏幕底端，鼠标移到底部边缘时自动弹出。
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={dockAutoHide}
                        onClick={() => setDockAutoHide(!dockAutoHide)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          dockAutoHide ? 'bg-primary' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`inline-block size-4.5 rounded-full bg-white shadow-sm transition-transform ${
                            dockAutoHide ? 'translate-x-5.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'shortcuts' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-muted-foreground">快捷键设置</h3>
                  <button
                    onClick={resetShortcuts}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-transparent hover:bg-white/[0.12] text-sm font-medium text-white transition-all cursor-pointer"
                  >
                    <RotateCcw className="size-4" />
                    <span>恢复默认</span>
                  </button>
                </div>

                <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
                  {SHORTCUT_DEFINITIONS.map((def) => {
                    const currentKey = shortcuts[def.key] || def.defaultKey
                    const isRecording = recordingAction === def.key

                    return (
                      <div key={def.key} className="flex items-center justify-between p-4.5 hover:bg-white/[0.02] transition-colors">
                        <div className="space-y-1">
                          <div className="font-bold text-base text-white flex items-center gap-2">
                            <span>{def.label}</span>
                            <span className="text-sm text-muted-foreground font-mono font-normal">
                              (默认: {formatShortcutDisplay(def.defaultKey)})
                            </span>
                          </div>
                          <div className="text-sm text-muted-foreground">{def.desc}</div>
                        </div>
                        <button
                          onClick={() => setRecordingAction(def.key)}
                          className={`px-4 py-2.5 rounded-xl font-mono font-bold text-sm transition-all cursor-pointer ${isRecording
                            ? 'bg-primary text-[#0B0C0E] animate-pulse'
                            : 'bg-transparent hover:bg-white/[0.12] text-white border border-border hover:border-primary/50'
                            }`}
                          title="点击录制新快捷键"
                        >
                          {isRecording ? '录制中... (ESC取消)' : formatShortcutDisplay(currentKey)}
                        </button>
                      </div>
                    )
                  })}
                </div>

                <div className="p-5 rounded-xl bg-primary/5 border border-primary/20 text-sm text-muted-foreground leading-relaxed">
                  支持单键（如 <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">Tab</kbd>、<kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">Space</kbd>、方向键）及组合键（如 <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">Ctrl+J</kbd>、<kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">Alt+K</kbd>），修改后即刻生效并持久化保存。
                </div>
              </div>
            )}

            {activeTab === 'learn' && (
              <div className="space-y-5">
                <h3 className="text-sm font-semibold text-muted-foreground">单元与学习设置</h3>
                <div className="p-6 rounded-lg border border-border space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-base text-white font-medium">每单元单词容量 (Unit Size)</span>
                    <span className="font-bold text-base text-primary">默认 20 词 / 单元</span>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    经过科学验证的黄金单次记忆容量，配合本章错词闭环重考，保证最佳记忆吸收率。
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'ai' && (
              <div className="space-y-6">
                {/* 顶部标题与快速重置 */}
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2.5">
                      <Bot className="size-4.5 text-primary" />
                      <span>AI 大模型与智能副驾配置</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm('确定要恢复 AI 模型的默认设置吗？')) {
                          resetAiConfig()
                          setAiTestResult(null)
                        }
                      }}
                      className="text-sm text-muted-foreground hover:text-primary flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="重置所有 AI 配置"
                    >
                      <RotateCcw className="size-4" />
                      <span>恢复默认配置</span>
                    </button>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
                    只有启用 AI 且配置 API Key 后，页面才会按当前显示模块补全缺失内容。
                  </p>
                </div>

                <label className="flex items-center justify-between gap-4 p-4 rounded-lg border border-border cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-white">启用 AI 功能</div>
                    <div className="text-xs text-muted-foreground mt-1">关闭后不会发起任何自动补全或智能问答请求</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={aiConfig.enabled}
                    onChange={(event) => updateAiConfig({ enabled: event.target.checked })}
                    className="size-4.5 accent-primary rounded cursor-pointer"
                  />
                </label>

                {/* 供应商预设网格选择 */}
                <div className="space-y-3">
                  <label className="text-sm font-semibold text-muted-foreground">
                    选择模型提供商 (Provider Preset)
                  </label>
                  <div className="grid grid-cols-2 gap-3.5">
                    {Object.values(AI_PROVIDER_PRESETS)
                      .filter((p) => !p.hidden)
                      .map((p) => {
                        const isSelected = aiConfig.provider === p.id
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setAiProvider(p.id)
                              setAiTestResult(null)
                            }}
                            className={`p-4 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between ${isSelected
                              ? 'border-primary bg-primary/5'
                              : 'border-border bg-transparent hover:border-primary/40 hover:bg-muted'
                              }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span className={`text-sm font-semibold truncate ${isSelected ? 'text-primary' : 'text-white'}`}>
                                {p.name}
                              </span>
                              {isSelected && (
                                <div className="size-4.5 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                                  <div className="size-2.5 rounded-full bg-primary" />
                                </div>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground leading-snug">
                              {p.tagline}
                            </p>
                          </button>
                        )
                      })}
                  </div>
                </div>

                {/* API Key 与 端点设置卡片 */}
                <div className="p-6 rounded-lg border border-border space-y-5">
                  {/* API Key */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-semibold text-white flex items-center gap-2">
                        <span>API 密钥 (API Key)</span>
                        {currentPreset.helpUrl && (
                          <a
                            href={currentPreset.helpUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm text-primary hover:underline flex items-center gap-1 font-normal"
                          >
                            <span>获取 Key</span>
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                      </label>
                      <span className="text-sm text-muted-foreground">本地存储，端到端直接调用</span>
                    </div>
                    <div className="relative">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={aiConfig.apiKey}
                        onChange={(e) => {
                          updateAiConfig({ apiKey: e.target.value.trim() })
                          setAiTestResult(null)
                        }}
                        placeholder={currentPreset.keyPlaceholder}
                        className="w-full bg-black/20 border border-border rounded-md px-4 py-3 pr-11 text-sm font-mono text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey(!showApiKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-white transition-colors cursor-pointer"
                        aria-label={showApiKey ? '隐藏密钥' : '显示密钥'}
                      >
                        {showApiKey ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                      </button>
                    </div>
                    <p className="text-sm text-muted-foreground/80 leading-relaxed">
                      密钥仅加密存储在本地浏览器（不上传云端，公用电脑仍请慎填）；请求优先由浏览器直连模型厂商，遇到跨域限制时经本站后端无状态转发，服务端不落盘、不写日志，也不参与账号同步。
                    </p>
                  </div>

                  {/* Endpoint Base URL */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-semibold text-white">API 端点地址 (Endpoint Base URL)</label>
                      {aiConfig.endpoint !== currentPreset.defaultEndpoint && (
                        <button
                          type="button"
                          onClick={() => {
                            updateAiConfig({ endpoint: currentPreset.defaultEndpoint })
                            setAiTestResult(null)
                          }}
                          className="text-sm text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="size-3.5" />
                          <span>恢复默认端点</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={aiConfig.endpoint}
                      onChange={(e) => {
                        updateAiConfig({ endpoint: e.target.value.trim() })
                        setAiTestResult(null)
                      }}
                      placeholder={currentPreset.defaultEndpoint}
                      className="w-full bg-black/20 border border-border rounded-md px-4 py-3 text-sm font-mono text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
                    />
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      兼容标准 OpenAI /chat/completions 路由规范，末尾路由将由系统自动智能兼容补齐。
                    </p>
                  </div>

                  {/* Model Selection & Free Input */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-semibold text-white flex items-center gap-2">
                        <span>模型版本名称 (Model ID)</span>
                      </label>
                      {currentPreset.modelsDocUrl && (
                        <a
                          href={currentPreset.modelsDocUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sm text-primary hover:underline flex items-center gap-1 font-medium cursor-pointer"
                          title="由于大模型版本迭代频繁，点击直达官网查阅最新支持的模型标识"
                        >
                          <span>查阅官网最新模型列表</span>
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                    </div>
                    <input
                      type="text"
                      value={aiConfig.model}
                      onChange={(e) => {
                        updateAiConfig({ model: e.target.value.trim() })
                        setAiTestResult(null)
                      }}
                      placeholder={currentPreset.modelPlaceholder || currentPreset.defaultModel}
                      className="w-full bg-black/20 border border-border rounded-md px-4 py-3 text-sm font-mono text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
                    />
                    {/* 常用推荐模型快捷标签 */}
                    {RECOMMENDED_MODELS[aiConfig.provider] && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <span className="text-xs text-muted-foreground">常用推荐：</span>
                        {RECOMMENDED_MODELS[aiConfig.provider].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              updateAiConfig({ model: m })
                              setAiTestResult(null)
                            }}
                            className={`px-2 py-0.5 rounded-lg text-xs font-mono transition-all cursor-pointer ${aiConfig.model === m
                              ? 'bg-primary/20 text-primary border border-primary/40 font-bold'
                              : 'bg-transparent text-muted-foreground hover:text-white hover:bg-white/10 border border-border'
                              }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-sm text-muted-foreground leading-relaxed">
                      <span>
                        {aiConfig.provider === 'doubao' ? (
                          <span className="text-amber-300/90">
                            火山引擎豆包：可填官方模型名称或您的专属接入点 ID（如 <code className="font-mono text-amber-200">ep-2024xxxxxx-xxxx</code>）。
                          </span>
                        ) : (
                          <span>大模型版本更新迭代较快，建议点击右上角官方文档链接获取最新模型代号。</span>
                        )}
                      </span>
                      {currentPreset.officialUrl && (
                        <a
                          href={currentPreset.officialUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline shrink-0 flex items-center gap-0.5"
                        >
                          <span>服务商官网</span>
                          <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Connection Test Action & Feedback */}
                  <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                    <button
                      type="button"
                      onClick={handleTestAi}
                      disabled={isTestingAi}
                      className="shrink-0 whitespace-nowrap px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-border text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isTestingAi ? (
                        <>
                          <Loader2 className="size-4 animate-spin text-primary" />
                          <span>正在连接并测试 API...</span>
                        </>
                      ) : (
                        <>
                          <Activity className="size-4 text-primary" />
                          <span>测试 API 连通性</span>
                        </>
                      )}
                    </button>

                    {aiTestResult && (
                      <div
                        className={`flex-1 min-w-0 px-4 py-2.5 rounded-xl border text-sm flex items-center gap-2.5 overflow-hidden ${aiTestResult.success
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                          }`}
                      >
                        {aiTestResult.success ? (
                          <>
                            <Check className="size-4 shrink-0 text-emerald-400" />
                            <span className="truncate">
                              连通成功！模型响应正常 (耗时 {aiTestResult.latencyMs}ms)
                            </span>
                          </>
                        ) : (
                          <>
                            <X className="size-4 shrink-0 text-rose-400" />
                            <span className="truncate" title={aiTestResult.error}>
                              测试失败: {aiTestResult.error}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 采样参数：同时作用于 AI 助教与 AI 字典 */}
                <div className="p-6 rounded-lg border border-border space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 size-6 rounded-md bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="size-3.5" />
                      </span>
                      <div>
                        <h4 className="text-sm font-semibold text-white">采样参数</h4>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                          随请求体一起发送，作用于全部 AI 场景（助教问答、AI 字典、口语陪练的对话）。口语陪练不再单独配置大模型，
                          只额外配置「语音合成」负责朗读。
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-medium text-white">温度 (temperature)</span>
                        <span className="font-mono text-sm font-bold text-primary">{aiConfig.temperature.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={aiConfig.temperature}
                        onChange={(e) => updateAiConfig({ temperature: parseFloat(e.target.value) })}
                        className="w-full accent-primary cursor-pointer"
                      />
                      <div className="flex items-center gap-1.5">
                        {[
                          { v: 0.3, label: '严谨' },
                          { v: 0.7, label: '平衡' },
                          { v: 1.0, label: '发散' },
                        ].map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => updateAiConfig({ temperature: p.v })}
                            className={`px-2 py-0.5 rounded-md text-[12px] border transition-all cursor-pointer ${Math.abs(aiConfig.temperature - p.v) < 0.001
                              ? 'bg-primary/20 text-primary border-primary/40 font-bold'
                              : 'bg-transparent text-muted-foreground border-border hover:text-white hover:bg-white/10'
                              }`}
                          >
                            {p.label} {p.v}
                          </button>
                        ))}
                      </div>
                      <p className="text-[12px] text-muted-foreground leading-relaxed">
                        越低越稳定可复现；结构化查词建议 0.3，答疑讲解建议 0.7。
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-medium text-white">最大输出 (max_tokens)</span>
                        <span className="font-mono text-sm font-bold text-primary">{aiConfig.maxTokens}</span>
                      </div>
                      <input
                        type="range"
                        min={256}
                        max={8192}
                        step={256}
                        value={aiConfig.maxTokens}
                        onChange={(e) => updateAiConfig({ maxTokens: parseInt(e.target.value, 10) })}
                        className="w-full accent-primary cursor-pointer"
                      />
                      <div className="flex items-center gap-1.5">
                        {[1024, 4096, 8192].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => updateAiConfig({ maxTokens: v })}
                            className={`px-2 py-0.5 rounded-md text-[12px] font-mono border transition-all cursor-pointer ${aiConfig.maxTokens === v
                              ? 'bg-primary/20 text-primary border-primary/40 font-bold'
                              : 'bg-transparent text-muted-foreground border-border hover:text-white hover:bg-white/10'
                              }`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                      <p className="text-[12px] text-muted-foreground leading-relaxed">
                        单次回复的 token 上限；AI 字典生成整条词条时建议不小于 4096。
                      </p>
                    </div>
                  </div>
                </div>

                {/* AI 核心应用场景与提示词卡片 */}
                <div className="p-6 rounded-lg border border-border space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/20 text-primary border border-primary/30">
                        场景一：智能问答
                      </span>
                      <h4 className="text-sm font-semibold text-white">LinguaLoop Copilot 系统提示词 (System Prompt)</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateAiConfig({ systemPrompt: DEFAULT_AI_CONFIG.systemPrompt })}
                      className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors cursor-pointer"
                      title="恢复默认系统提示词"
                    >
                      <RotateCcw className="size-3" />
                      <span>恢复默认提示词</span>
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    内置高水准英语教学辅导提示词，专注于辅导英语词汇构词、语法难点、长难句结构拆解与写作润色，并坚决拒绝任何与英语学习无关的外部话题。
                  </p>
                  <textarea
                    rows={5}
                    value={aiConfig.systemPrompt}
                    onChange={(e) => updateAiConfig({ systemPrompt: e.target.value })}
                    className="w-full bg-black/20 border border-border rounded-xl p-3 text-xs font-mono text-white/90 focus:outline-none focus:border-primary/60 leading-relaxed resize-none"
                    placeholder="输入 LinguaLoop Copilot 系统提示词..."
                  />
                  <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 text-xs text-muted-foreground leading-relaxed flex items-start gap-2.5">

                    <div>
                      <strong className="text-white">场景二：AI 字典（结构化单词数据查询）</strong>
                      <p className="mt-0.5 text-muted-foreground/90">
                        在词典页面未收录或请求 AI 深度查词时，系统将以词库真实单词为参考示例，自动依照 word-data-builder skill 规则生成完整规范的单词 JSON 数据。
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(activeTab === 'tts' || activeTab === 'asr') && (
              <SpeakingTtsPanel onGoAiModels={() => { setRecordingAction(null); setActiveTab('ai') }} />
            )}

            {activeTab === 'storage' && <ObjectStoragePanel />}

            {activeTab === 'sync' && <CloudSyncPanel />}

            {activeTab === 'dictionary' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    离线大词库与本地缓存 (Offline Dictionary & Cache)
                  </h3>
                  <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
                    系统在本地 IndexedDB 高速存储了超过 10,000 个核心词汇，背词、查词与拼读均在本地 0 毫秒完成，无惧断网且零 AI Token 消耗。
                  </p>
                </div>

                {/* 词库概况状态卡片 */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-5 rounded-lg border border-border flex flex-col justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      本地常驻核心词汇
                    </span>
                    <div className="flex items-baseline gap-2 mt-3">
                      <span className="text-3xl font-semibold font-mono text-primary">
                        {isLoadingWordCount ? (
                          <Loader2 className="size-6 animate-spin text-primary inline-block" />
                        ) : (
                          offlineWordsCount !== null ? offlineWordsCount.toLocaleString() : '--'
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">词</span>
                    </div>
                    <div className="mt-2 text-xs text-primary flex items-center gap-1.5">
                      <CheckCircle className="size-3.5" />
                      <span>跨词库智能去重与聚合</span>
                    </div>
                  </div>

                  <div className="p-5 rounded-lg border border-border flex flex-col justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      内置词库覆盖体系
                    </span>
                    <div className="text-2xl font-semibold font-mono text-foreground mt-3">
                      5 <span className="text-xs font-normal text-muted-foreground">套权威大词典</span>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      四六级 · 考研 · 4000词 · IT · 基础
                    </div>
                  </div>

                  <div className="p-5 rounded-lg border border-border flex flex-col justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      离线查询响应延迟
                    </span>
                    <div className="text-2xl font-semibold font-mono text-foreground mt-3">
                      &lt; 5 <span className="text-xs font-normal text-muted-foreground">毫秒</span>
                    </div>
                    <div className="mt-2 text-xs text-primary flex items-center gap-1.5">
                      <span>本地 IndexedDB 事务级检索</span>
                    </div>
                  </div>
                </div>

                {/* 词库详细覆盖说明 */}
                <div className="p-6 rounded-lg border border-border space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BookOpen className="size-5 text-primary" />
                      <h4 className="text-sm font-semibold text-foreground">融合词典特色与构成</h4>
                    </div>
                    <button
                      onClick={refreshWordCount}
                      disabled={isLoadingWordCount}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-transparent hover:bg-white/10 text-xs text-muted-foreground hover:text-white transition-all cursor-pointer"
                    >
                      <RefreshCw className={`size-3.5 ${isLoadingWordCount ? 'animate-spin' : ''}`} />
                      <span>刷新统计</span>
                    </button>
                  </div>
                  <ul className="text-xs sm:text-sm text-muted-foreground space-y-2.5 leading-relaxed">
                    <li className="flex items-start gap-2">
                      <span className="text-primary font-bold">1.</span>
                      <span><strong>自然拼读音节切分：</strong>全量支持国际自然拼读划分，包含辅音丛与元音连读规则。</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-primary font-bold">2.</span>
                      <span><strong>词根词缀构词法：</strong>智能合并前缀、词根、后缀与中文衍生逻辑，举一反三快速扩充词汇量。</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-primary font-bold">3.</span>
                      <span><strong>AI 额度节省保护：</strong>用户日常背词或查询系统已收录单词时，优先直接读取本地离线库，无需发起任何 AI 大模型请求。</span>
                    </li>
                  </ul>
                </div>

                {/* 重新构建/修复离线词库操作 */}
                <div className="p-5 rounded-lg border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                      <span>重新同步与构建离线词库</span>
                    </h4>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-xl leading-relaxed">
                      如果内置词库有更新，或本地缓存出现缺失，可随时触发全量重新构建。这不会清空您的错词本和已学数据。
                    </p>
                  </div>
                  <button
                    onClick={handleRebuildDictionaryCache}
                    className="shrink-0 inline-flex items-center gap-2 h-8 px-3 rounded-md bg-primary text-[#0B0C0E] text-[14px] font-medium transition-colors cursor-pointer hover:bg-primary/90"
                  >
                    <RefreshCw className="size-4" />
                    <span>立即重构离线词库</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 底部完成按钮 */}
        <div className="flex justify-end pt-4 border-t border-border shrink-0">
          <button
            onClick={() => {
              setRecordingAction(null)
              setSettingsModalOpen(false)
            }}
            className="h-9 px-4 rounded-md bg-primary text-[#0B0C0E] text-[14px] font-medium transition-colors cursor-pointer hover:bg-primary/90"
          >
            完成并保存
          </button>
        </div>
      </div>
    </div>
  )
}
