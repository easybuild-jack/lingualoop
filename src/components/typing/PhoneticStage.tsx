'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { motion } from 'framer-motion'
import confetti from 'canvas-confetti'
import { ChevronLeft, ChevronRight, CheckCircle2, RotateCcw, Shuffle } from 'lucide-react'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { audioEngine } from '@/core/audioEngine'
import { isShortcutMatch, DEFAULT_SHORTCUTS } from '@/lib/shortcuts'
import { validatePhonetic } from '@/lib/dictationValidator'
import {
  removeLastPhoneticSymbol,
  type PhoneticPracticeItem,
} from '@/lib/phoneticPractice'
import { PhoneticCard } from '@/components/typing/PhoneticCard'
import { UnitLoadingSkeleton } from '@/components/typing/UnitLoadingSkeleton'

interface PhoneticStageProps {
  words: PhoneticPracticeItem[]
  activeIndex: number
  isFinished: boolean
  categoryLabel: string
  onChangeIndex: (nextIndex: number) => void
  onFinish: () => void
  onRestartRound: () => void
  onNextRandomRound: () => void
}

const NAV_BUTTON_CLASS =
  'shrink-0 size-10 xl:size-11 rounded-full flex items-center justify-center transition-colors text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent'

/** 默写音标舞台：基于音标示例词池的随机练习 */
export function PhoneticStage({
  words,
  activeIndex,
  isFinished,
  categoryLabel,
  onChangeIndex,
  onFinish,
  onRestartRound,
  onNextRandomRound,
}: PhoneticStageProps) {
  const phoneticPreference = useWorkspaceStore((s) => s.phoneticPreference)
  const audioRate = useWorkspaceStore((s) => s.audioRate)
  const shortcuts = useWorkspaceStore((s) => s.shortcuts)
  const isKeySoundEnabled = useWorkspaceStore((s) => s.isKeySoundEnabled)
  const keySoundVolume = useWorkspaceStore((s) => s.keySoundVolume)

  const [input, setInput] = useState('')
  const [isPassed, setIsPassed] = useState(false)
  const [isError, setIsError] = useState(false)
  const [isPeeking, setIsPeeking] = useState(false)

  const passTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const nextRoundBtnRef = useRef<HTMLButtonElement>(null)
  const restartBtnRef = useRef<HTMLButtonElement>(null)

  const currentItem = words[activeIndex]

  const clearPendingTimers = useCallback(() => {
    if (passTimerRef.current) {
      clearTimeout(passTimerRef.current)
      passTimerRef.current = null
    }
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current)
      errorTimerRef.current = null
    }
  }, [])

  const resetWordInputState = useCallback(() => {
    clearPendingTimers()
    setInput('')
    setIsPassed(false)
    setIsError(false)
    setIsPeeking(false)
  }, [clearPendingTimers])

  // 组件卸载时清理定时器
  useEffect(() => {
    return clearPendingTimers
  }, [clearPendingTimers])

  // 结算页自动放礼花并聚焦「换一批随机练」
  useEffect(() => {
    if (!isFinished) return
    if (typeof window !== 'undefined') {
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } })
    }
    const timer = setTimeout(() => {
      nextRoundBtnRef.current?.focus()
    }, 60)
    return () => clearTimeout(timer)
  }, [isFinished])

  const playCurrentAudio = useCallback(() => {
    if (!currentItem) return
    audioEngine.playPronunciation(currentItem.word, phoneticPreference, audioRate)
  }, [currentItem, phoneticPreference, audioRate])

  const handlePrev = useCallback(() => {
    if (activeIndex <= 0) return
    resetWordInputState()
    const nextIdx = activeIndex - 1
    onChangeIndex(nextIdx)
    const target = words[nextIdx]
    if (target) {
      audioEngine.playPronunciation(target.word, phoneticPreference, audioRate)
    }
  }, [activeIndex, resetWordInputState, onChangeIndex, words, phoneticPreference, audioRate])

  const handleNext = useCallback(() => {
    if (activeIndex >= words.length - 1) return
    resetWordInputState()
    const nextIdx = activeIndex + 1
    onChangeIndex(nextIdx)
    const target = words[nextIdx]
    if (target) {
      audioEngine.playPronunciation(target.word, phoneticPreference, audioRate)
    }
    audioEngine.prefetchWordAudio(words[nextIdx + 1]?.word, phoneticPreference)
  }, [activeIndex, resetWordInputState, words, onChangeIndex, phoneticPreference, audioRate])

  const handleAppendSymbol = useCallback(
    (sym: string) => {
      if (isPassed || isFinished) return
      setIsError(false)
      setInput((prev) => prev + sym)
    },
    [isPassed, isFinished]
  )

  const handleBackspace = useCallback(() => {
    if (isPassed || isFinished) return
    setIsError(false)
    setInput((prev) => removeLastPhoneticSymbol(prev))
  }, [isPassed, isFinished])

  const handleClear = useCallback(() => {
    if (isPassed || isFinished) return
    setIsError(false)
    setInput('')
  }, [isPassed, isFinished])

  const handleSubmit = useCallback(() => {
    if (!currentItem || !input.trim() || isPassed || isFinished) return
    const ok = validatePhonetic(input, currentItem.phonetic, currentItem.phonetic)
    if (ok) {
      clearPendingTimers()
      setIsError(false)
      setIsPassed(true)
      if (isKeySoundEnabled) {
        audioEngine.playCorrectSound(keySoundVolume)
      }

      passTimerRef.current = setTimeout(() => {
        resetWordInputState()
        if (activeIndex >= words.length - 1) {
          onFinish()
        } else {
          const nextIdx = activeIndex + 1
          onChangeIndex(nextIdx)
          const nextWord = words[nextIdx]
          if (nextWord) {
            audioEngine.playPronunciation(nextWord.word, phoneticPreference, audioRate)
          }
          audioEngine.prefetchWordAudio(words[nextIdx + 1]?.word, phoneticPreference)
        }
      }, 480)
    } else {
      if (isKeySoundEnabled) {
        audioEngine.playBeepSound(keySoundVolume)
      }
      setIsError(true)
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current)
      errorTimerRef.current = setTimeout(() => {
        setIsError(false)
      }, 650)
    }
  }, [
    currentItem,
    input,
    isPassed,
    isFinished,
    clearPendingTimers,
    resetWordInputState,
    phoneticPreference,
    audioRate,
    activeIndex,
    words,
    onFinish,
    onChangeIndex,
    isKeySoundEnabled,
    keySoundVolume,
  ])

  // 全局键盘快捷键
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        return
      }

      if (isFinished) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          const focusedNext = document.activeElement === nextRoundBtnRef.current
          if (focusedNext) {
            restartBtnRef.current?.focus()
          } else {
            nextRoundBtnRef.current?.focus()
          }
        }
        return
      }

      if (isShortcutMatch(e, shortcuts?.peekHint || DEFAULT_SHORTCUTS.peekHint)) {
        e.preventDefault()
        setIsPeeking(true)
        return
      }

      if (e.key === 'Enter') {
        e.preventDefault()
        handleSubmit()
        return
      }

      if (e.key === 'Backspace') {
        e.preventDefault()
        handleBackspace()
        return
      }

      if (isShortcutMatch(e, shortcuts?.replayAudio || DEFAULT_SHORTCUTS.replayAudio)) {
        e.preventDefault()
        playCurrentAudio()
        return
      }

      if (isShortcutMatch(e, shortcuts?.prevWord || DEFAULT_SHORTCUTS.prevWord)) {
        e.preventDefault()
        handlePrev()
        return
      }

      if (isShortcutMatch(e, shortcuts?.nextWord || DEFAULT_SHORTCUTS.nextWord)) {
        e.preventDefault()
        handleNext()
        return
      }

      if (isShortcutMatch(e, shortcuts?.restartUnit || DEFAULT_SHORTCUTS.restartUnit)) {
        e.preventDefault()
        onRestartRound()
        return
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (isShortcutMatch(e, shortcuts?.peekHint || DEFAULT_SHORTCUTS.peekHint)) {
        setIsPeeking(false)
      }
    }

    const handleBlur = () => {
      setIsPeeking(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
      setIsPeeking(false)
    }
  }, [
    isFinished,
    shortcuts,
    handleSubmit,
    handleBackspace,
    playCurrentAudio,
    handlePrev,
    handleNext,
    onRestartRound,
  ])

  if (isFinished) {
    const baseFocusRing =
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background'
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-xl w-full py-10 text-center space-y-7 relative z-20"
      >
        <CheckCircle2 className="size-10 text-primary mx-auto" strokeWidth={1.5} />

        <div className="space-y-3">
          <h2 className="text-3xl font-medium text-white tracking-tight">本轮音标练习完成</h2>
          <p className="text-sm text-[#9CA3AF]">
            已完成「{categoryLabel}」本轮 {words.length} 个示例词的音标默写，继续巩固或换一批随机抽题。
          </p>
        </div>

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            ref={restartBtnRef}
            type="button"
            onClick={onRestartRound}
            className={`flex items-center gap-2 h-10 px-4 rounded-lg border border-border text-foreground hover:bg-muted text-sm transition-colors cursor-pointer ${baseFocusRing}`}
          >
            <RotateCcw className="size-4" />
            <span>重练本组</span>
          </button>

          <button
            ref={nextRoundBtnRef}
            type="button"
            onClick={onNextRandomRound}
            className={`flex items-center gap-2 h-10 px-5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors cursor-pointer ${baseFocusRing}`}
          >
            <Shuffle className="size-4" />
            <span>换一批随机练</span>
          </button>
        </div>
      </motion.div>
    )
  }

  return (
    <div className="relative w-full flex items-center justify-center gap-4 xl:gap-6 shrink-0">
      <button
        type="button"
        onClick={handlePrev}
        disabled={activeIndex <= 0 || words.length === 0}
        className={NAV_BUTTON_CLASS}
        title="上一词 (←)"
        aria-label="上一词"
      >
        <ChevronLeft className="size-6" />
      </button>

      <div className="relative flex flex-col items-center shrink-0">
        <div className="relative w-[800px] h-[580px] xl:w-[940px] xl:h-[630px] 2xl:w-[1060px] 2xl:h-[680px] max-w-[94vw] overflow-hidden shrink-0">
          {!currentItem ? (
            <UnitLoadingSkeleton />
          ) : (
            <PhoneticCard
              item={currentItem}
              currentIndex={activeIndex}
              total={words.length}
              input={input}
              isPassed={isPassed}
              isError={isError}
              isPeeking={isPeeking}
              onPeekChange={setIsPeeking}
              onAppendSymbol={handleAppendSymbol}
              onBackspace={handleBackspace}
              onClear={handleClear}
              onSubmit={handleSubmit}
              onPlayAudio={playCurrentAudio}
            />
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={handleNext}
        disabled={activeIndex >= words.length - 1 || words.length === 0}
        className={NAV_BUTTON_CLASS}
        title="下一词 (→)"
        aria-label="下一词"
      >
        <ChevronRight className="size-6" />
      </button>
    </div>
  )
}
