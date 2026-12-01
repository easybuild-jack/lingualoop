'use client'

import React, { useState, useEffect, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { Shuffle, BookOpen } from 'lucide-react'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { SkinPicker } from '@/components/layout/SkinPicker'
import { Select, type SelectOption } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { PhoneticStage } from '@/components/typing/PhoneticStage'
import {
  PHONETIC_PRACTICE_CATEGORIES,
  PHONETIC_ROUND_SIZE_OPTIONS,
  getPhoneticPracticePool,
  drawPhoneticPracticeRound,
  type PhoneticPracticeCategory,
  type PhoneticPracticeItem,
  type PhoneticRoundSize,
} from '@/lib/phoneticPractice'

const ACCENT_OPTIONS: SelectOption<'us' | 'uk'>[] = [
  { value: 'us', label: '美音 (US)' },
  { value: 'uk', label: '英音 (UK)' },
]

export default function PhoneticsPage() {
  const phoneticPreference = useWorkspaceStore((s) => s.phoneticPreference)
  const setPhoneticPreference = useWorkspaceStore((s) => s.setPhoneticPreference)

  const [category, setCategory] = useState<PhoneticPracticeCategory>('all')
  const [roundSize, setRoundSize] = useState<PhoneticRoundSize>(15)
  const [roundId, setRoundId] = useState(0)
  const [roundWords, setRoundWords] = useState<PhoneticPracticeItem[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [isFinished, setIsFinished] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)

  // 带示例词数量的分类下拉选项
  const categoryOptions = useMemo<SelectOption<PhoneticPracticeCategory>[]>(() => {
    return PHONETIC_PRACTICE_CATEGORIES.map((opt) => {
      const count = getPhoneticPracticePool(opt.value).length
      return {
        value: opt.value,
        label: `${opt.label} (${count})`,
      }
    })
  }, [])

  const currentCategoryLabel = useMemo(() => {
    return PHONETIC_PRACTICE_CATEGORIES.find((c) => c.value === category)?.label || '全部音标'
  }, [category])

  const startNewRound = useCallback(
    (nextCategory: PhoneticPracticeCategory, nextSize: PhoneticRoundSize) => {
      const nextWords = drawPhoneticPracticeRound(nextCategory, nextSize)
      setRoundWords(nextWords)
      setActiveIndex(0)
      setIsFinished(false)
      setRoundId((id) => id + 1)
    },
    []
  )

  const handleCategoryChange = (nextCategory: PhoneticPracticeCategory) => {
    setCategory(nextCategory)
    startNewRound(nextCategory, roundSize)
  }

  const handleRoundSizeChange = (nextSize: PhoneticRoundSize) => {
    setRoundSize(nextSize)
    startNewRound(category, nextSize)
  }

  // 客户端首次挂载时异步随机生成第一轮（避免 SSR 随机不一致）
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      startNewRound('all', 15)
    })
    return () => cancelAnimationFrame(rafId)
  }, [startNewRound])

  // 吸顶滚动阴影监听
  useEffect(() => {
    const mainEl = document.querySelector('main')
    const handleScroll = () => {
      const top = mainEl ? mainEl.scrollTop : window.scrollY
      setIsScrolled(top > 10)
    }

    handleScroll()
    mainEl?.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('scroll', handleScroll, { passive: true })

    return () => {
      mainEl?.removeEventListener('scroll', handleScroll)
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  const total = roundWords.length
  const progress =
    total > 0 ? (isFinished ? 100 : Math.min(100, ((activeIndex + 1) / total) * 100)) : 0

  return (
    <div className="flex-1 min-h-full flex flex-col justify-between relative pb-1">
      {/* 音标练习专属吸顶工具栏：分类筛选 + 每轮题数 + 口音 + 换一批 */}
      <header
        className={`sticky top-0 z-40 w-full bg-background flex items-center justify-center px-6 pointer-events-auto shrink-0 border-b border-border transition-shadow ${
          isScrolled ? 'shadow-[0_4px_16px_-8px_rgba(0,0,0,0.25)]' : ''
        }`}
      >
        <div className="h-14 xl:h-15 flex items-center gap-3 xl:gap-5 text-sm w-[800px] xl:w-[940px] 2xl:w-[1060px] max-w-[94vw] justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Select<PhoneticPracticeCategory>
              value={category}
              onChange={handleCategoryChange}
              options={categoryOptions}
            />

            <Tooltip content="前往音标学习页查看 48 个音标与示例" side="bottom">
              <Link
                href="/phonetics/learn"
                className="hidden sm:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors whitespace-nowrap"
              >
                <BookOpen className="size-3.5" />
                <span>音标表</span>
              </Link>
            </Tooltip>
          </div>

          <div className="flex items-center gap-1.5 xl:gap-2.5 shrink-0">
            <Select<PhoneticRoundSize>
              value={roundSize}
              onChange={handleRoundSizeChange}
              options={PHONETIC_ROUND_SIZE_OPTIONS}
            />

            <Select<'us' | 'uk'>
              value={phoneticPreference}
              onChange={setPhoneticPreference}
              options={ACCENT_OPTIONS}
            />

            <Tooltip content="重新随机抽取一批示例词" side="bottom">
              <button
                type="button"
                onClick={() => startNewRound(category, roundSize)}
                className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <Shuffle className="size-3.5" />
                <span>换一批</span>
              </button>
            </Tooltip>

            <SkinPicker />
          </div>
        </div>

        {total > 0 && (
          <div className="absolute left-0 right-0 -bottom-px h-0.5 pointer-events-none" aria-hidden="true">
            <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
          </div>
        )}
      </header>

      <div className="flex-1 flex items-center justify-center relative w-full px-4 py-2 my-auto shrink-0">
        <PhoneticStage
          key={roundId}
          words={roundWords}
          activeIndex={activeIndex}
          isFinished={isFinished}
          categoryLabel={currentCategoryLabel}
          onChangeIndex={setActiveIndex}
          onFinish={() => setIsFinished(true)}
          onRestartRound={() => {
            setActiveIndex(0)
            setIsFinished(false)
            setRoundId((id) => id + 1)
          }}
          onNextRandomRound={() => startNewRound(category, roundSize)}
        />
      </div>
    </div>
  )
}
