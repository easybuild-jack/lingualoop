'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  Search,
  Volume2,
  Star,
  Copy,
  Check,
  X,
  ArrowUpRight,
  Sparkles,
  Loader2,
  Languages,
  BookOpen,
  AlertCircle,
  Settings,
} from 'lucide-react'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import { useGenieEffect } from '@/components/ai/useGenieEffect'
import { audioEngine } from '@/core/audioEngine'
import { toggleStarWord } from '@/db'
import { isShortcutMatch, DEFAULT_SHORTCUTS, formatShortcutDisplay } from '@/lib/shortcuts'
import { listPhonetics, mergePosList } from '@/lib/wordDisplay'
import {
  detectQuickLookupIntent,
  lookupQuickWord,
  translateQuickText,
  type QuickWordLookupOutcome,
  type QuickTranslateOutcome,
} from '@/lib/quickLookup'
import { startRouteProgressBar } from '@/components/layout/RouteProgressBar'
import type { WordItem } from '@/types'

const LAST_LOOKUP_STORAGE_KEY = 'lingualoop_last_dict_lookup_v1'
export const OPEN_QUICK_LOOKUP_EVENT = 'lingualoop:open-quick-lookup'

export function triggerQuickLookupSpotlight(initialText?: string) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(OPEN_QUICK_LOOKUP_EVENT, { detail: { text: initialText } }))
}

type SpotlightResult =
  | { kind: 'word'; outcome: QuickWordLookupOutcome }
  | { kind: 'translate'; outcome: QuickTranslateOutcome }
  | null

export function QuickLookupSpotlight() {
  const router = useRouter()
  const shortcuts = useWorkspaceStore((s) => s.shortcuts)
  const phoneticPreference = useWorkspaceStore((s) => s.phoneticPreference)
  const audioRate = useWorkspaceStore((s) => s.audioRate)
  const starredWordIds = useWorkspaceStore((s) => s.starredWordIds)
  const syncStarredWordIds = useWorkspaceStore((s) => s.syncStarredWordIds)
  const setSettingsModalOpen = useWorkspaceStore((s) => s.setSettingsModalOpen)
  const currentBookId = useWorkspaceStore((s) => s.currentBookId)

  const aiConfig = useAiAssistantStore((s) => s.aiConfig)
  const isAiDrawerOpen = useAiAssistantStore((s) => s.isOpen)
  const toggleAiDrawer = useAiAssistantStore((s) => s.toggleDrawer)
  const setAiActiveTab = useAiAssistantStore((s) => s.setActiveTab)
  const sendAiMessage = useAiAssistantStore((s) => s.sendMessage)

  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<SpotlightResult>(null)
  const [recentQueries, setRecentQueries] = useState<string[]>([])
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const requestSeqRef = useRef(0)

  const shortcutKey = shortcuts?.quickLookup || DEFAULT_SHORTCUTS.quickLookup || 'Ctrl+K'
  const shortcutLabel = formatShortcutDisplay(shortcutKey)
  const detectedIntent = detectQuickLookupIntent(query)

  const pushRecent = useCallback((text: string) => {
    const clean = text.trim()
    if (!clean) return
    setRecentQueries((prev) => [clean, ...prev.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 6))
  }, [])

  const runLookup = useCallback(
    async (rawText: string, forceMode?: 'word' | 'translate') => {
      const trimmed = rawText.trim()
      if (!trimmed) {
        setResult(null)
        return
      }

      const mode = forceMode || (detectQuickLookupIntent(trimmed) === 'word' ? 'word' : 'translate')
      const seq = ++requestSeqRef.current
      setIsLoading(true)
      setResult(null)
      pushRecent(trimmed)

      try {
        if (mode === 'word') {
          const outcome = await lookupQuickWord(trimmed, aiConfig)
          if (seq !== requestSeqRef.current) return
          setResult({ kind: 'word', outcome })
        } else {
          const outcome = await translateQuickText(trimmed, aiConfig)
          if (seq !== requestSeqRef.current) return
          setResult({ kind: 'translate', outcome })
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false)
        }
      }
    },
    [aiConfig, pushRecent]
  )

  const closeSpotlight = useCallback(() => {
    requestSeqRef.current += 1
    setIsOpen(false)
    setIsLoading(false)
    const prev = previousFocusRef.current
    previousFocusRef.current = null
    if (prev && typeof prev.focus === 'function') {
      setTimeout(() => prev.focus(), 20)
    }
  }, [])

  const openSpotlight = useCallback(
    (prefillText?: string) => {
      previousFocusRef.current = document.activeElement as HTMLElement | null
      const selectedText =
        prefillText !== undefined
          ? prefillText
          : window.getSelection?.()?.toString().trim() || ''

      setIsOpen(true)
      void syncStarredWordIds()

      if (selectedText && selectedText.length <= 240) {
        setQuery(selectedText)
        void runLookup(selectedText)
      }

      setTimeout(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 20)
    },
    [runLookup, syncStarredWordIds]
  )

  // 全局监听快捷键（默认 Ctrl+K）与自定义打开事件
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isShortcutMatch(e, shortcutKey)) {
        e.preventDefault()
        if (isOpen) {
          closeSpotlight()
        } else {
          openSpotlight()
        }
        return
      }

      if (isOpen && e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeSpotlight()
      }
    }

    const handleCustomOpen = (e: Event) => {
      const customEvent = e as CustomEvent<{ text?: string }>
      openSpotlight(customEvent.detail?.text)
    }

    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener(OPEN_QUICK_LOOKUP_EVENT, handleCustomOpen)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener(OPEN_QUICK_LOOKUP_EVENT, handleCustomOpen)
    }
  }, [shortcutKey, isOpen, openSpotlight, closeSpotlight])

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500)
    } catch {
      // ignore clipboard error
    }
  }

  const handleOpenInDictionary = (word: WordItem) => {
    try {
      localStorage.setItem(
        LAST_LOOKUP_STORAGE_KEY,
        JSON.stringify({
          word,
          sourceBookId: 'quick_lookup',
          sourceBookName: '快捷查词',
          isCurrentBook: false,
        })
      )
    } catch {
      // ignore storage error
    }
    closeSpotlight()
    startRouteProgressBar()
    router.push('/dictionary')
  }

  const handleAskAiAssistant = (promptText: string) => {
    closeSpotlight()
    setAiActiveTab('chat')
    if (!isAiDrawerOpen) {
      toggleAiDrawer()
    }
    void sendAiMessage(promptText)
  }

  const handleToggleStar = async (word: WordItem) => {
    await toggleStarWord(word.id, currentBookId || 'book_basewords', word)
    await syncStarredWordIds()
  }

  const { elRef: genieRef, shouldRender, isAnimating, phase } = useGenieEffect({
    isOpen,
    targetSlot: 'lookup',
    closeDurationMs: 500,
    openDurationMs: 380,
  })

  if (!shouldRender) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="快捷查词与快译"
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        phase === 'closing' ? 'pointer-events-none' : ''
      }`}
    >
      {/* 独立背景遮罩层：避免父级 opacity-0 把卡片本身的漏斗收起动效一起提前淡没 */}
      <div
        aria-hidden="true"
        onClick={closeSpotlight}
        className={`absolute inset-0 bg-background/65 transition-opacity duration-300 ${
          phase === 'closing' ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <div
        ref={genieRef}
        onClick={(e) => e.stopPropagation()}
        style={{ willChange: 'transform, clip-path, opacity' }}
        className={`relative z-10 w-[560px] h-[440px] max-w-[92vw] max-h-[82vh] rounded-xl border border-border bg-sidebar overflow-hidden flex flex-col ${
          isAnimating ? 'pointer-events-none shadow-none' : 'shadow-2xl'
        }`}
      >
        {/* 顶部搜索输入栏 */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void runLookup(query)
          }}
          className="shrink-0 flex items-center gap-3 px-4 h-14 border-b border-border"
        >
          {isLoading ? (
            <Loader2 className="size-4.5 text-primary animate-spin shrink-0" />
          ) : detectedIntent === 'translate' ? (
            <Languages className="size-4.5 text-primary shrink-0" />
          ) : (
            <Search className="size-4.5 text-muted-foreground shrink-0" />
          )}

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入单词秒查词典，或短语/中英文句子快译…"
            className="flex-1 bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground/60 outline-none"
          />

          {detectedIntent !== 'empty' && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-muted text-[11px] text-muted-foreground shrink-0">
              {detectedIntent === 'word' ? '词典查词' : '轻量快译'}
            </span>
          )}

          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setResult(null)
                inputRef.current?.focus()
              }}
              className="size-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              aria-label="清空"
            >
              <X className="size-4" />
            </button>
          )}

          <button
            type="submit"
            disabled={!query.trim() || isLoading}
            className="h-8 px-3 rounded-md bg-primary hover:bg-primary/90 disabled:opacity-40 text-primary-foreground text-xs font-medium transition-colors cursor-pointer shrink-0"
          >
            查询
          </button>
        </form>

        {/* 主体结果区 */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 custom-scrollbar flex flex-col">
          {/* 空状态与最近查询 */}
          {!result && !isLoading && (
            <div className="space-y-4">
              <div className="text-xs text-muted-foreground leading-relaxed space-y-1.5">
                <p>
                  • 输入<span className="text-foreground font-medium">单个英文单词</span>（如{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('resilient')
                      void runLookup('resilient', 'word')
                    }}
                    className="font-mono text-primary hover:underline cursor-pointer"
                  >
                    resilient
                  </button>
                  ）：优先离线词库秒查音标与核心释义
                </p>
                <p>
                  • 输入<span className="text-foreground font-medium">短语、句子或中文</span>（如{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('take it for granted')
                      void runLookup('take it for granted', 'translate')
                    }}
                    className="font-mono text-primary hover:underline cursor-pointer"
                  >
                    take it for granted
                  </button>{' '}
                  /{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('循序渐进')
                      void runLookup('循序渐进', 'translate')
                    }}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    循序渐进
                  </button>
                  ）：自动触发轻量中英互译
                </p>
              </div>

              {recentQueries.length > 0 && (
                <div className="pt-2 border-t border-dashed border-border">
                  <div className="text-[11px] text-muted-foreground mb-2">最近查询</div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentQueries.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setQuery(item)
                          void runLookup(item)
                        }}
                        className="px-2.5 py-1 rounded-md border border-border bg-muted/40 hover:bg-muted text-xs text-foreground transition-colors cursor-pointer"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 加载态 */}
          {isLoading && (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-primary" />
              <span>{detectedIntent === 'word' ? '正在检索词典…' : '正在快速翻译…'}</span>
            </div>
          )}

          {/* 单词查词结果 */}
          {!isLoading && result?.kind === 'word' && (
            <div className="flex-1 flex flex-col gap-4">
              {result.outcome.status === 'found' ? (
                (() => {
                  const word = result.outcome.word
                  const phonetics = listPhonetics(word)
                  const posList = mergePosList(word.posList || [])
                  const isStarred = starredWordIds.includes(word.id)

                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <h3 className="font-serif text-3xl text-foreground font-medium leading-tight">
                              {word.name}
                            </h3>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                              {result.outcome.source === 'ai' ? 'AI 词典' : '离线词库'}
                            </span>
                          </div>

                          {phonetics.length > 0 && (
                            <div className="mt-1.5 flex items-center gap-3 flex-wrap font-serif text-sm text-muted-foreground">
                              {phonetics.map((p, i) => (
                                <span key={i} className="inline-flex items-baseline gap-1">
                                  {p.label && <span className="font-sans text-[11px] opacity-70">{p.label}</span>}
                                  <span>{p.text}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => audioEngine.playPronunciation(word.name, phoneticPreference, audioRate)}
                            className="size-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
                            title="播放读音"
                            aria-label="播放读音"
                          >
                            <Volume2 className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStar(word)}
                            className={`size-8 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                              isStarred
                                ? 'text-amber-400 bg-amber-400/10'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                            }`}
                            title={isStarred ? '移出生词本' : '加入生词本'}
                            aria-label={isStarred ? '移出生词本' : '加入生词本'}
                          >
                            <Star className={`size-4 ${isStarred ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-sm leading-relaxed">
                        {posList.map((group, idx) => (
                          <div key={idx} className="flex items-baseline gap-2">
                            {group.pos && group.pos !== 'other' && (
                              <span className="font-mono text-xs text-primary shrink-0">{group.pos}</span>
                            )}
                            <span className="text-foreground/90">{group.means.join('；')}</span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-auto pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void runLookup(word.name, 'translate')}
                          className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Languages className="size-3.5" />
                          <span>切换为快译</span>
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleAskAiAssistant(`请结合常见语境讲解一下单词 "${word.name}" 的核心用法、搭配与近义词辨析。`)
                            }
                            className="h-8 px-2.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Sparkles className="size-3.5" />
                            <span>问 AI 助手</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenInDictionary(word)}
                            className="h-8 px-3 rounded-md bg-primary/15 text-primary hover:bg-primary/20 text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <BookOpen className="size-3.5" />
                            <span>查看完整词典</span>
                            <ArrowUpRight className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </>
                  )
                })()
              ) : result.outcome.status === 'need_ai' ? (
                <div className="py-4 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    本地离线词库未收录「<span className="text-foreground font-mono">{query.trim()}</span>」，配置 AI 模型后可联网核验并自动缓存。
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      closeSpotlight()
                      setSettingsModalOpen(true)
                    }}
                    className="h-8 px-3 rounded-md border border-border text-xs text-foreground hover:bg-muted inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="size-3.5" />
                    <span>前往配置 AI 模型</span>
                  </button>
                </div>
              ) : result.outcome.status === 'not_found' ? (
                <div className="py-4 text-center space-y-2">
                  <p className="text-sm text-muted-foreground">
                    未找到严格匹配的英文单词「<span className="text-foreground font-mono">{query.trim()}</span>」，请检查拼写。
                  </p>
                  <button
                    type="button"
                    onClick={() => void runLookup(query, 'translate')}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    改用快译尝试理解 →
                  </button>
                </div>
              ) : (
                <div className="py-3 flex items-center gap-2 text-xs text-destructive">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{result.outcome.message}</span>
                </div>
              )}
            </div>
          )}

          {/* 快译结果 */}
          {!isLoading && result?.kind === 'translate' && (
            <div className="flex-1 flex flex-col gap-4">
              {result.outcome.status === 'ok' ? (
                (() => {
                  const data = result.outcome.data
                  const englishToSpeak = data.direction === 'zh2en' ? data.translation : data.sourceText
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-primary/10 text-primary text-[11px] font-medium">
                            {data.direction === 'en2zh' ? '英 → 中' : '中 → 英'}
                          </span>
                          <p
                            className={`text-lg sm:text-xl text-foreground leading-relaxed ${
                              data.direction === 'zh2en' ? 'font-serif' : ''
                            }`}
                          >
                            {data.translation}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => audioEngine.playPronunciation(englishToSpeak, phoneticPreference, audioRate)}
                            className="size-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
                            title="朗读英文"
                            aria-label="朗读英文"
                          >
                            <Volume2 className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopy(data.translation, 'main')}
                            className="size-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            title="复制译文"
                            aria-label="复制译文"
                          >
                            {copiedKey === 'main' ? (
                              <Check className="size-4 text-emerald-400" />
                            ) : (
                              <Copy className="size-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {data.alternatives.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] text-muted-foreground">其他地道表达</div>
                          <div className="flex flex-wrap gap-1.5">
                            {data.alternatives.map((alt, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => void handleCopy(alt, `alt-${i}`)}
                                className="px-2.5 py-1 rounded-md border border-border bg-muted/40 hover:bg-muted text-xs text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                title="点击复制"
                              >
                                <span>{alt}</span>
                                {copiedKey === `alt-${i}` && <Check className="size-3 text-emerald-400" />}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {data.note && (
                        <p className="text-xs text-muted-foreground bg-card/60 border border-border/70 rounded-lg px-3 py-2">
                          💡 {data.note}
                        </p>
                      )}

                      <div className="mt-auto pt-3 border-t border-border flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleAskAiAssistant(
                              `请帮我深入讲解一下这句话/表达的语法结构与地道用法：\n原文：${data.sourceText}\n参考译文：${data.translation}`
                            )
                          }
                          className="h-8 px-3 rounded-md bg-primary/15 text-primary hover:bg-primary/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Sparkles className="size-3.5" />
                          <span>转交 AI 助手继续聊</span>
                          <ArrowUpRight className="size-3.5" />
                        </button>
                      </div>
                    </>
                  )
                })()
              ) : result.outcome.status === 'need_ai' ? (
                <div className="py-4 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    短语与句子快译需要配置 AI 模型；单个英文单词可直接离线秒查。
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      closeSpotlight()
                      setSettingsModalOpen(true)
                    }}
                    className="h-8 px-3 rounded-md border border-border text-xs text-foreground hover:bg-muted inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="size-3.5" />
                    <span>前往配置 AI 模型</span>
                  </button>
                </div>
              ) : (
                <div className="py-3 flex items-center gap-2 text-xs text-destructive">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{result.outcome.message}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 底部极简快捷键提示 */}
        <div className="shrink-0 px-4 py-2 border-t border-border bg-card/40 flex items-center justify-between text-[11px] text-muted-foreground select-none">
          <span>支持先划选页面文本再按 {shortcutLabel} 直接查译</span>
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono text-foreground">Enter</kbd> 查询
            </span>
            <span>
              <kbd className="font-mono text-foreground">Esc</kbd> 关闭
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

