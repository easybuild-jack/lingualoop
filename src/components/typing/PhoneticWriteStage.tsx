'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import confetti from 'canvas-confetti'
import {
  ChevronLeft,
  ChevronRight,
  Volume2,
  Trophy,
  Sparkles,
  Check,
  X,
  RotateCcw,
  ArrowRight,
  AlertCircle,
  Loader2,
  Plus,
} from 'lucide-react'
import type { IpaSymbolItem } from '@/resources/phoneticsData'
import type { PhoneticScoreRecord } from '@/types'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { audioEngine } from '@/core/audioEngine'
import { dictionaryLoader } from '@/core/dictionaryLoader'
import { getRepositories } from '@/db/repository'
import { reportCloudError } from '@/core/cloud/notices'
import { formatShortcutDisplay, DEFAULT_SHORTCUTS, isShortcutMatch } from '@/lib/shortcuts'
import {
  MIN_WRITE_WORDS,
  evaluatePhoneticWriteChallenge,
  findSimpleStemDuplicate,
  type PhoneticChallengeEvaluation,
} from '@/lib/phoneticChallenge'
import { WORD_HEADER_BUTTON_CLASS } from '@/components/word/WordDisplay'
import { renderHighlightedWord } from '@/components/phonetics-learn/IpaMatrixView'
import { UnitLoadingSkeleton } from '@/components/typing/UnitLoadingSkeleton'

interface PhoneticWriteStageProps {
  symbols: IpaSymbolItem[]
  activeIndex: number
  onChangeIndex: (nextIndex: number) => void
  onNextRandomRound: () => void
}

const NAV_BUTTON_CLASS =
  'shrink-0 size-10 xl:size-11 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent'

/** 触发破纪录双侧礼花动效 */
function fireRecordBreakConfetti() {
  if (typeof window === 'undefined') return
  confetti({
    particleCount: 65,
    angle: 60,
    spread: 60,
    origin: { x: 0.15, y: 0.65 },
  })
  confetti({
    particleCount: 65,
    angle: 120,
    spread: 60,
    origin: { x: 0.85, y: 0.65 },
  })
}

export function PhoneticWriteStage({
  symbols,
  activeIndex,
  onChangeIndex,
  onNextRandomRound,
}: PhoneticWriteStageProps) {
  const phoneticPreference = useWorkspaceStore((s) => s.phoneticPreference)
  const audioRate = useWorkspaceStore((s) => s.audioRate)
  const shortcuts = useWorkspaceStore((s) => s.shortcuts)
  const isKeySoundEnabled = useWorkspaceStore((s) => s.isKeySoundEnabled)
  const keySoundVolume = useWorkspaceStore((s) => s.keySoundVolume)

  const [scoresMap, setScoresMap] = useState<Record<string, PhoneticScoreRecord>>({})
  const [wordsInput, setWordsInput] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [inputTip, setInputTip] = useState('')
  const [isPeeking, setIsPeeking] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const [evaluation, setEvaluation] = useState<PhoneticChallengeEvaluation | null>(null)
  const [recordOutcome, setRecordOutcome] = useState<{
    kind: 'broken' | 'first' | 'normal'
    previousBest: number
    delta: number
  } | null>(null)
  const [showBestPopover, setShowBestPopover] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const requestSeqRef = useRef(0)
  const currentSymbol = symbols[activeIndex]
  const currentBestRecord = currentSymbol ? scoresMap[currentSymbol.id] : undefined

  const peekKey = formatShortcutDisplay(shortcuts?.peekHint || DEFAULT_SHORTCUTS.peekHint)

  // 预热全量内置词库索引 + 加载已保存的单音标最高分
  useEffect(() => {
    let cancelled = false
    void dictionaryLoader.ensureLexiconIndex()
    getRepositories()
      .phoneticScores.getAll()
      .then((list) => {
        if (cancelled) return
        const next: Record<string, PhoneticScoreRecord> = {}
        for (const rec of list) {
          next[rec.symbolId] = rec
        }
        setScoresMap(next)
      })
      .catch((err) => {
        console.warn('[phoneticWrite] failed to load phonetic scores:', err)
        reportCloudError(err, '读取音标最高分')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const resetCurrentChallenge = useCallback(() => {
    requestSeqRef.current += 1
    setIsChecking(false)
    setWordsInput([])
    setDraft('')
    setInputTip('')
    setIsPeeking(false)
    setEvaluation(null)
    setRecordOutcome(null)
    setShowBestPopover(false)
    setTimeout(() => inputRef.current?.focus(), 20)
  }, [])

  const playSymbolSound = useCallback(() => {
    if (!currentSymbol) return
    audioEngine.playPhoneticSound(currentSymbol.symbol, 0.9)
  }, [currentSymbol])

  const playWordSound = useCallback(
    (word: string) => {
      audioEngine.playPronunciation(word, phoneticPreference, audioRate)
    },
    [phoneticPreference, audioRate]
  )

  const handlePrev = useCallback(() => {
    if (activeIndex <= 0) return
    resetCurrentChallenge()
    onChangeIndex(activeIndex - 1)
  }, [activeIndex, resetCurrentChallenge, onChangeIndex])

  const handleNext = useCallback(() => {
    if (activeIndex >= symbols.length - 1) {
      resetCurrentChallenge()
      onNextRandomRound()
      return
    }
    resetCurrentChallenge()
    onChangeIndex(activeIndex + 1)
  }, [activeIndex, symbols.length, resetCurrentChallenge, onChangeIndex, onNextRandomRound])

  /** 将输入框中的词（支持一次粘贴多个逗号/空格分隔词）加入词条列表 */
  const commitDraftWords = useCallback(
    (rawText: string, currentList: string[]): { nextList: string[]; tip: string } => {
      if (!currentSymbol) return { nextList: currentList, tip: '' }
      const tokens = rawText
        .split(/[\s,，;；]+/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)

      if (tokens.length === 0) return { nextList: currentList, tip: '' }

      const nextList = [...currentList]
      let tip = ''

      for (const token of tokens) {
        if (!/^[a-z]+(?:[-'][a-z]+)*$/.test(token)) {
          tip = `「${token}」不是有效的英文单词`
          continue
        }
        if (nextList.includes(token)) {
          tip = `「${token}」已添加过，换一个新词吧`
          continue
        }
        const stemConflict = findSimpleStemDuplicate(token, nextList, currentSymbol.symbol)
        if (stemConflict) {
          tip = `已包含同词根「${stemConflict}」，换一个新词更有挑战`
          continue
        }
        nextList.push(token)
      }

      return { nextList, tip }
    },
    [currentSymbol]
  )

  const handleAddDraft = useCallback(() => {
    if (!draft.trim() || evaluation || isChecking) return
    const { nextList, tip } = commitDraftWords(draft, wordsInput)
    setWordsInput(nextList)
    setDraft('')
    setInputTip(tip)
  }, [draft, evaluation, isChecking, commitDraftWords, wordsInput])

  const handleRemoveWord = (targetWord: string) => {
    if (evaluation || isChecking) return
    setWordsInput((prev) => prev.filter((w) => w !== targetWord))
    setInputTip('')
    inputRef.current?.focus()
  }

  const handleSubmit = useCallback(async () => {
    if (!currentSymbol || isChecking || evaluation) return

    let finalWords = wordsInput
    if (draft.trim()) {
      const { nextList, tip } = commitDraftWords(draft, wordsInput)
      finalWords = nextList
      setWordsInput(nextList)
      setDraft('')
      if (tip) setInputTip(tip)
    }

    if (finalWords.length < MIN_WRITE_WORDS) {
      setInputTip(`至少需要写出 ${MIN_WRITE_WORDS} 个不重复的单词才能校验`)
      inputRef.current?.focus()
      return
    }

    const seq = ++requestSeqRef.current
    setIsChecking(true)
    setInputTip('')
    setIsPeeking(false)
    try {
      const result = await evaluatePhoneticWriteChallenge(finalWords, currentSymbol)
      // 校验期间若用户已切题或重置，丢弃过期结果
      if (seq !== requestSeqRef.current) return
      setEvaluation(result)

      const prevBest = scoresMap[currentSymbol.id]?.bestScore ?? 0
      if (result.totalScore > 0 && result.totalScore > prevBest) {
        const isFirst = prevBest === 0
        setRecordOutcome({
          kind: isFirst ? 'first' : 'broken',
          previousBest: prevBest,
          delta: result.totalScore - prevBest,
        })

        if (isKeySoundEnabled) {
          audioEngine.playCorrectSound(keySoundVolume)
        }
        if (isFirst) {
          if (typeof window !== 'undefined') {
            confetti({ particleCount: 55, spread: 60, origin: { y: 0.62 } })
          }
        } else {
          fireRecordBreakConfetti()
        }

        const correctWords = result.entries
          .filter((e) => e.status === 'correct')
          .map((e) => e.word)
        const nextRecord: PhoneticScoreRecord = {
          symbolId: currentSymbol.id,
          bestScore: result.totalScore,
          bestWords: correctWords,
          bestSpellings: result.coveredSpellings,
          updatedAt: Date.now(),
        }
        setScoresMap((prev) => ({ ...prev, [currentSymbol.id]: nextRecord }))
        getRepositories()
          .phoneticScores.putBest(nextRecord)
          .catch((err) => {
            console.warn('[phoneticWrite] failed to persist best score:', err)
            reportCloudError(err, '保存音标最高分')
          })
      } else {
        setRecordOutcome({
          kind: 'normal',
          previousBest: prevBest,
          delta: 0,
        })
        if (result.isAllCorrect && isKeySoundEnabled) {
          audioEngine.playCorrectSound(keySoundVolume)
        } else if (result.errorCount > 0 && isKeySoundEnabled) {
          audioEngine.playBeepSound(keySoundVolume)
        }
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setIsChecking(false)
      }
    }
  }, [
    currentSymbol,
    isChecking,
    evaluation,
    wordsInput,
    draft,
    commitDraftWords,
    scoresMap,
    isKeySoundEnabled,
    keySoundVolume,
  ])

  // 全局快捷键：Alt 偷看拼写、Ctrl+J 播音标音、非输入框时 ←/→ 切题
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isShortcutMatch(e, shortcuts?.peekHint || DEFAULT_SHORTCUTS.peekHint)) {
        if (!evaluation) {
          e.preventDefault()
          setIsPeeking(true)
        }
        return
      }

      if (isShortcutMatch(e, shortcuts?.replayAudio || DEFAULT_SHORTCUTS.replayAudio)) {
        e.preventDefault()
        playSymbolSound()
        return
      }

      const target = e.target as HTMLElement
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        return
      }

      if (evaluation && e.key === 'Enter') {
        e.preventDefault()
        handleNext()
        return
      }

      if (isShortcutMatch(e, shortcuts?.prevWord || DEFAULT_SHORTCUTS.prevWord)) {
        e.preventDefault()
        handlePrev()
      } else if (isShortcutMatch(e, shortcuts?.nextWord || DEFAULT_SHORTCUTS.nextWord)) {
        e.preventDefault()
        handleNext()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (isShortcutMatch(e, shortcuts?.peekHint || DEFAULT_SHORTCUTS.peekHint)) {
        setIsPeeking(false)
      }
    }

    const handleBlur = () => setIsPeeking(false)

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [shortcuts, evaluation, playSymbolSound, handlePrev, handleNext])

  const pendingTotalCount = wordsInput.length + (draft.trim() ? 1 : 0)

  const peekHandlers = {
    onPointerDown: () => !evaluation && setIsPeeking(true),
    onPointerUp: () => setIsPeeking(false),
    onPointerLeave: () => setIsPeeking(false),
  }

  return (
    <div className="relative w-full flex items-center justify-center gap-4 xl:gap-6 shrink-0">
      <button
        type="button"
        onClick={handlePrev}
        disabled={activeIndex <= 0 || symbols.length === 0}
        className={NAV_BUTTON_CLASS}
        title="上一个音标 (←)"
        aria-label="上一个音标"
      >
        <ChevronLeft className="size-6" />
      </button>

      <div className="relative flex flex-col items-center shrink-0">
        <div className="relative w-[800px] min-h-[580px] xl:w-[940px] xl:min-h-[630px] 2xl:w-[1060px] 2xl:min-h-[680px] max-w-[94vw] shrink-0">
          {!currentSymbol ? (
            <UnitLoadingSkeleton />
          ) : (
            <div className="relative w-full h-full flex flex-col justify-between select-none pt-11 xl:pt-12 pb-4">
              {/* 顶部左侧：进度与分类 */}
              <div className="absolute top-2 left-0 xl:top-3 h-8 flex items-center gap-3 z-20 text-[14px] text-muted-foreground">
                <div className="flex items-baseline gap-1.5 tabular-nums whitespace-nowrap">
                  <span className="text-foreground font-medium">
                    {Math.min(activeIndex + 1, symbols.length)} / {symbols.length}
                  </span>
                  <span className="text-muted-foreground">音标</span>
                </div>
                <span className="text-xs px-2 py-0.5 rounded bg-muted/70 text-muted-foreground">
                  {currentSymbol.categoryLabel}
                </span>
              </div>

              {/* 顶部右侧：历史最高分 + 偷看拼写 + 发音 */}
              <div className="absolute top-2 right-0 xl:top-3 flex items-center gap-1.5 z-20">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => currentBestRecord && setShowBestPopover((v) => !v)}
                    className={`h-8 px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs border transition-colors ${
                      currentBestRecord
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-400 hover:bg-amber-500/15 cursor-pointer'
                        : 'border-border bg-muted/40 text-muted-foreground cursor-default'
                    }`}
                    title={currentBestRecord ? '点击查看破纪录词单' : '尚无最高分纪录'}
                  >
                    <Trophy className="size-3.5" />
                    <span className="tabular-nums font-medium">
                      {currentBestRecord ? `最高 ${currentBestRecord.bestScore} 分` : '暂无纪录'}
                    </span>
                  </button>

                  {showBestPopover && currentBestRecord && (
                    <div className="absolute right-0 mt-1.5 w-64 rounded-lg border border-border bg-sidebar p-3 shadow-xl text-left z-30 animate-in fade-in-50 duration-100">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-amber-400">
                          历史最高 {currentBestRecord.bestScore} 分
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowBestPopover(false)}
                          className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-muted-foreground mb-1.5">
                        破纪录代表词（{currentBestRecord.bestWords.length} 词）：
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {currentBestRecord.bestWords.map((w) => (
                          <span
                            key={w}
                            className="px-1.5 py-0.5 rounded bg-muted text-xs font-serif text-foreground"
                          >
                            {w}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {!evaluation && (
                  <button
                    type="button"
                    {...peekHandlers}
                    className={`${WORD_HEADER_BUTTON_CLASS} ${
                      isPeeking
                        ? 'text-accent bg-accent/10'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                    title="按住鼠标或快捷键偷看常见拼写提示"
                  >
                    {isPeeking ? '正在偷看' : '偷看拼写'}
                    <kbd className="font-mono text-[11px] opacity-70">{peekKey}</kbd>
                  </button>
                )}

                <button
                  type="button"
                  onClick={playSymbolSound}
                  className="size-9 rounded-md text-muted-foreground hover:text-primary hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
                  title="播放音标读音"
                  aria-label="播放音标读音"
                >
                  <Volume2 className="size-4.5" />
                </button>
              </div>

              {/* 头部：大号目标音标与拼写提示 */}
              <div className="text-center mt-2">
                <button
                  type="button"
                  onClick={playSymbolSound}
                  className="group inline-flex items-baseline gap-2 cursor-pointer"
                  title="点击播放单音素读音"
                >
                  <h2 className="font-serif text-5xl sm:text-6xl xl:text-[68px] text-primary leading-none group-hover:opacity-90 transition-opacity">
                    /{currentSymbol.symbol}/
                  </h2>
                </button>
                <p className="mt-2 text-xs sm:text-sm text-muted-foreground">
                  {currentSymbol.name} · {currentSymbol.subcategory}
                </p>

                <div className="h-7 mt-1.5 flex items-center justify-center">
                  {isPeeking || evaluation ? (
                    <div className="inline-flex items-center gap-2 text-xs text-muted-foreground animate-in fade-in-50 duration-100">
                      <span>常见拼写</span>
                      <div className="inline-flex items-center gap-1.5">
                        {currentSymbol.commonSpellings.map((sp) => {
                          const covered = evaluation?.coveredSpellings.includes(sp)
                          return (
                            <span
                              key={sp}
                              className={`px-1.5 py-0.5 rounded font-serif text-sm border ${
                                covered
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400 font-medium'
                                  : 'border-border bg-muted/60 text-accent'
                              }`}
                            >
                              {sp}
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground/70">
                      写出至少 {MIN_WRITE_WORDS} 个包含 /{currentSymbol.symbol}/ 的英文单词，写得越多且全对分数不封顶
                    </span>
                  )}
                </div>
              </div>

              {/* 中间内容区：输入态 vs 校验结算态 */}
              <AnimatePresence mode="wait">
                {!evaluation ? (
                  <motion.div
                    key="input-mode"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="flex-1 flex flex-col justify-center gap-5 w-full max-w-2xl mx-auto py-4"
                  >
                    {/* 已录入词条列表 */}
                    <div className="min-h-[96px] rounded-xl border border-dashed border-border bg-card/40 p-4 flex flex-wrap content-start gap-2">
                      {wordsInput.length === 0 ? (
                        <div className="w-full h-16 flex items-center justify-center text-xs text-muted-foreground/70">
                          在下方输入单词后按回车或空格添加，例如输入 3 个及以上冲高分…
                        </div>
                      ) : (
                        wordsInput.map((w, idx) => (
                          <motion.span
                            key={w}
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="inline-flex items-center gap-1.5 h-8 pl-3 pr-2 rounded-lg border border-border bg-muted text-sm font-serif text-foreground"
                          >
                            <span className="text-[11px] font-mono text-muted-foreground/70">{idx + 1}.</span>
                            <span>{w}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveWord(w)}
                              className="size-4 rounded hover:bg-background/60 inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              aria-label={`删除 ${w}`}
                            >
                              <X className="size-3" />
                            </button>
                          </motion.span>
                        ))
                      )}
                    </div>

                    {/* 单词输入框 + 操作按钮 */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 border-b-2 border-primary/50 focus-within:border-primary pb-1.5 transition-colors">
                        <input
                          ref={inputRef}
                          type="text"
                          value={draft}
                          disabled={isChecking}
                          onChange={(e) => {
                            const val = e.target.value
                            // 输入空格或逗号时立即生成词条
                            if (/[\s,，;；]$/.test(val)) {
                              const { nextList, tip } = commitDraftWords(val, wordsInput)
                              setWordsInput(nextList)
                              setDraft('')
                              setInputTip(tip)
                            } else {
                              setDraft(val)
                              if (inputTip) setInputTip('')
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              if (draft.trim()) {
                                handleAddDraft()
                              } else if (wordsInput.length >= MIN_WRITE_WORDS) {
                                void handleSubmit()
                              }
                            } else if (e.key === 'Backspace' && !draft && wordsInput.length > 0) {
                              e.preventDefault()
                              setWordsInput((prev) => prev.slice(0, -1))
                            }
                          }}
                          placeholder="输入英文单词，按 Enter 或空格添加（再次按 Enter 提交校验）"
                          className="flex-1 bg-transparent text-lg sm:text-xl font-serif text-foreground placeholder:font-sans placeholder:text-sm placeholder:text-muted-foreground/60 outline-none"
                          autoFocus
                        />

                        {draft.trim() && (
                          <button
                            type="button"
                            onClick={handleAddDraft}
                            className="h-8 px-2.5 rounded-md border border-border text-xs text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="size-3.5" />
                            添加
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs min-h-5">
                        <div className="flex items-center gap-1.5">
                          {inputTip ? (
                            <span className="text-amber-400 inline-flex items-center gap-1">
                              <AlertCircle className="size-3.5 shrink-0" />
                              {inputTip}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              已添加 <span className="font-mono text-primary font-medium">{wordsInput.length}</span> 词
                              {wordsInput.length < MIN_WRITE_WORDS
                                ? `（还差 ${MIN_WRITE_WORDS - wordsInput.length} 词可提交）`
                                : '（可继续多写冲更高分，覆盖多种拼写有额外加分）'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {wordsInput.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setWordsInput([])
                                setDraft('')
                                setInputTip('')
                                inputRef.current?.focus()
                              }}
                              className="h-8 px-2.5 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="size-3.5" />
                              清空
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={pendingTotalCount < MIN_WRITE_WORDS || isChecking}
                            onClick={() => void handleSubmit()}
                            className="h-8 px-3.5 rounded-md bg-primary hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed text-primary-foreground text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            {isChecking ? (
                              <>
                                <Loader2 className="size-3.5 animate-spin" />
                                校验中…
                              </>
                            ) : (
                              <>
                                <Check className="size-3.5" />
                                提交校验
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="result-mode"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="flex-1 flex flex-col gap-4 w-full max-w-3xl mx-auto py-3"
                  >
                    {/* 得分与破纪录动效横幅 */}
                    <div
                      className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
                        recordOutcome?.kind === 'broken'
                          ? 'border-amber-500/50 bg-amber-500/10 shadow-[0_0_24px_-6px_rgba(245,158,11,0.35)]'
                          : recordOutcome?.kind === 'first'
                            ? 'border-primary/40 bg-primary/10'
                            : 'border-border bg-card/60'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <motion.div
                          initial={{ scale: 0.7 }}
                          animate={{ scale: 1 }}
                          transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                          className="text-left"
                        >
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono text-4xl font-bold text-foreground tabular-nums">
                              {evaluation.totalScore}
                            </span>
                            <span className="text-xs text-muted-foreground">分</span>

                            {recordOutcome?.kind === 'broken' && (
                              <motion.span
                                initial={{ scale: 0.6, rotate: -6 }}
                                animate={{ scale: 1, rotate: 0 }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-black text-xs font-semibold"
                              >
                                <Trophy className="size-3" />
                                破纪录 +{recordOutcome.delta}
                              </motion.span>
                            )}

                            {recordOutcome?.kind === 'first' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-medium">
                                <Sparkles className="size-3" />
                                新纪录建立
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-muted-foreground mt-1">
                            正确 {evaluation.correctCount} / {evaluation.entries.length} 词
                            {recordOutcome?.kind === 'normal' && recordOutcome.previousBest > 0 && (
                              <span>
                                {' '}
                                · 历史最高 {recordOutcome.previousBest} 分
                                {recordOutcome.previousBest >= evaluation.totalScore
                                  ? `（还差 ${recordOutcome.previousBest - evaluation.totalScore + 1} 分破纪录）`
                                  : ''}
                              </span>
                            )}
                          </p>
                        </motion.div>
                      </div>

                      {/* 分数拆解明细 */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {evaluation.baseScore > 0 && (
                          <span className="px-2 py-0.5 rounded bg-muted text-foreground">
                            基础 +{evaluation.baseScore}
                          </span>
                        )}
                        {evaluation.allCorrectBonus > 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                            全对连击 +{evaluation.allCorrectBonus}
                          </span>
                        )}
                        {evaluation.diversityBonus > 0 && (
                          <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400">
                            拼写多样 +{evaluation.diversityBonus}
                          </span>
                        )}
                        {evaluation.fullSpellingBonus > 0 && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 font-medium">
                            全拼写制霸 +{evaluation.fullSpellingBonus}
                          </span>
                        )}
                        {evaluation.errorPenalty > 0 && (
                          <span className="px-2 py-0.5 rounded bg-destructive/15 text-destructive">
                            错词 -{evaluation.errorPenalty}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 逐词校验结果 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[200px] overflow-y-auto custom-scrollbar pr-1">
                      {evaluation.entries.map((entry, idx) => {
                        const isOk = entry.status === 'correct'
                        const isNotFound = entry.status === 'not_found'
                        return (
                          <div
                            key={`${entry.word}-${idx}`}
                            onClick={() => !isNotFound && playWordSound(entry.word)}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors ${
                              isOk
                                ? 'border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 cursor-pointer'
                                : isNotFound
                                  ? 'border-amber-500/30 bg-amber-500/5'
                                  : 'border-destructive/30 bg-destructive/5 hover:bg-destructive/10 cursor-pointer'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <span className="font-serif text-base text-foreground font-medium">
                                  {entry.word}
                                </span>
                                {entry.phoneticDisplay && (
                                  <span className="font-serif text-xs text-muted-foreground">
                                    {entry.phoneticDisplay}
                                  </span>
                                )}
                                {entry.matchedSpelling && (
                                  <span className="text-[11px] px-1.5 py-px rounded bg-emerald-500/15 text-emerald-400 font-mono">
                                    {entry.matchedSpelling}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground truncate mt-0.5">
                                {isOk
                                  ? entry.meaning || '包含目标音标'
                                  : isNotFound
                                    ? '未查到该词，请检查拼写'
                                    : `不含 /${currentSymbol.symbol}/ 音素`}
                              </p>
                            </div>
                            <span className="shrink-0">
                              {isOk ? (
                                <Check className="size-4 text-emerald-400" />
                              ) : isNotFound ? (
                                <AlertCircle className="size-4 text-amber-400" />
                              ) : (
                                <X className="size-4 text-destructive" />
                              )}
                            </span>
                          </div>
                        )
                      })}
                    </div>

                    {/* 标准参考词速览（对照拼写查漏补缺） */}
                    <div className="rounded-lg border border-dashed border-border px-3.5 py-2.5">
                      <div className="text-[11px] text-muted-foreground mb-1.5">
                        标准参考词（点击可朗读）：
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                        {currentSymbol.words.map((w) => (
                          <button
                            key={w.word}
                            type="button"
                            onClick={() => playWordSound(w.word)}
                            className="inline-flex items-baseline gap-1.5 text-sm hover:opacity-80 cursor-pointer"
                            title={`${w.word} ${w.phonetic} ${w.meaning}`}
                          >
                            <span className="font-serif">
                              {renderHighlightedWord(w.word, w.highlight)}
                            </span>
                            <span className="font-serif text-xs text-muted-foreground">
                              {w.phonetic}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 底部操作按钮 */}
                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={resetCurrentChallenge}
                        className="h-9 px-4 rounded-lg border border-border text-foreground hover:bg-muted text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="size-3.5" />
                        <span>再挑战一次</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleNext}
                        className="h-9 px-5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>{activeIndex >= symbols.length - 1 ? '换一批音标' : '下一个音标'}</span>
                        <ArrowRight className="size-3.5" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={handleNext}
        disabled={symbols.length === 0}
        className={NAV_BUTTON_CLASS}
        title="下一个音标 (→)"
        aria-label="下一个音标"
      >
        <ChevronRight className="size-6" />
      </button>
    </div>
  )
}

