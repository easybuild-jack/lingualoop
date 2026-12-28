'use client'

import React, { useState, useEffect, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { Shuffle, BookOpen } from 'lucide-react'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { SkinPicker } from '@/components/layout/SkinPicker'
import { Select, type SelectOption } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { PhoneticStage } from '@/components/typing/PhoneticStage'
import { PhoneticWriteStage } from '@/components/typing/PhoneticWriteStage'
import { PhoneticSymbolMultiSelect } from '@/components/typing/PhoneticSymbolMultiSelect'
import type { IpaSymbolItem } from '@/resources/phoneticsData'
import { IPA_SYMBOLS_DATA } from '@/resources/phoneticsData'
import {
  PHONETIC_PRACTICE_CATEGORIES,
  PHONETIC_ROUND_SIZE_OPTIONS,
  getPhoneticPracticePool,
  drawPhoneticPracticeRound,
  type PhoneticPracticeCategory,
  type PhoneticPracticeItem,
  type PhoneticRoundSize,
} from '@/lib/phoneticPractice'
import { drawPhoneticSymbolsRound } from '@/lib/phoneticChallenge'

type PhoneticPracticeTab = 'spell_ipa' | 'write_words'

const ACCENT_OPTIONS: SelectOption<'us' | 'uk'>[] = [
  { value: 'us', label: '美音 (US)' },
  { value: 'uk', label: '英音 (UK)' },
]

export default function PhoneticsPage() {
  const phoneticPreference = useWorkspaceStore((s) => s.phoneticPreference)
  const setPhoneticPreference = useWorkspaceStore((s) => s.setPhoneticPreference)

  const [practiceTab, setPracticeTab] = useState<PhoneticPracticeTab>('spell_ipa')
  const [category, setCategory] = useState<PhoneticPracticeCategory>('all')
  const [selectedSymbolIds, setSelectedSymbolIds] = useState<string[]>([])
  const [roundSize, setRoundSize] = useState<PhoneticRoundSize>(15)
  const [roundId, setRoundId] = useState(0)

  // 模式 1（看词拼音标）状态
  const [roundWords, setRoundWords] = useState<PhoneticPracticeItem[]>([])
  const [activeWordIndex, setActiveWordIndex] = useState(0)
  const [isWordRoundFinished, setIsWordRoundFinished] = useState(false)

  // 模式 2（看音标写词）状态
  const [roundSymbols, setRoundSymbols] = useState<IpaSymbolItem[]>([])
  const [activeSymbolIndex, setActiveSymbolIndex] = useState(0)

  const [isScrolled, setIsScrolled] = useState(false)

  // 带数量统计的分类下拉选项（随当前模式显示词数或音标数）
  const categoryOptions = useMemo<SelectOption<PhoneticPracticeCategory>[]>(() => {
    return PHONETIC_PRACTICE_CATEGORIES.map((opt) => {
      const count =
        practiceTab === 'spell_ipa'
          ? getPhoneticPracticePool(opt.value).length
          : opt.value === 'all'
            ? IPA_SYMBOLS_DATA.length
            : IPA_SYMBOLS_DATA.filter((s) => s.category === opt.value).length
      return {
        value: opt.value,
        label: `${opt.label} (${count})`,
      }
    })
  }, [practiceTab])

  const categorySymbols = useMemo(() => {
    if (category === 'all') return []
    return IPA_SYMBOLS_DATA.filter((s) => s.category === category)
  }, [category])

  const currentCategoryLabel = useMemo(() => {
    const baseLabel =
      PHONETIC_PRACTICE_CATEGORIES.find((c) => c.value === category)?.label || '全部音标'
    if (selectedSymbolIds.length === 0) return baseLabel
    const selectedSet = new Set(selectedSymbolIds)
    const matched = categorySymbols.filter((s) => selectedSet.has(s.id))
    if (matched.length === 0) return baseLabel
    if (matched.length <= 3) {
      return `${baseLabel} · ${matched.map((s) => `/${s.symbol}/`).join(' ')}`
    }
    return `${baseLabel} · 已选 ${matched.length} 个音标`
  }, [category, categorySymbols, selectedSymbolIds])

  const startNewRound = useCallback(
    (
      nextCategory: PhoneticPracticeCategory,
      nextSize: PhoneticRoundSize,
      nextSymbolIds: readonly string[] = []
    ) => {
      setRoundWords(drawPhoneticPracticeRound(nextCategory, nextSize, nextSymbolIds))
      setActiveWordIndex(0)
      setIsWordRoundFinished(false)

      setRoundSymbols(drawPhoneticSymbolsRound(nextCategory, nextSymbolIds))
      setActiveSymbolIndex(0)

      setRoundId((id) => id + 1)
    },
    []
  )

  const handleCategoryChange = (nextCategory: PhoneticPracticeCategory) => {
    setCategory(nextCategory)
    setSelectedSymbolIds([])
    startNewRound(nextCategory, roundSize, [])
  }

  const handleSelectedSymbolsApply = (nextSymbolIds: string[]) => {
    setSelectedSymbolIds(nextSymbolIds)
    startNewRound(category, roundSize, nextSymbolIds)
  }

  const handleRoundSizeChange = (nextSize: PhoneticRoundSize) => {
    setRoundSize(nextSize)
    startNewRound(category, nextSize, selectedSymbolIds)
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

  const total = practiceTab === 'spell_ipa' ? roundWords.length : roundSymbols.length
  const currentIdx = practiceTab === 'spell_ipa' ? activeWordIndex : activeSymbolIndex
  const progress =
    total > 0
      ? practiceTab === 'spell_ipa' && isWordRoundFinished
        ? 100
        : Math.min(100, ((currentIdx + 1) / total) * 100)
      : 0

  return (
    <div className="flex-1 min-h-full flex flex-col justify-between relative pb-1">
      {/* 音标练习专属吸顶工具栏：双模式切换 + 分类筛选 + 题数/口音/换一批 */}
      <header
        className={`sticky top-0 z-40 w-full bg-background flex items-center justify-center px-6 pointer-events-auto shrink-0 border-b border-border transition-shadow ${
          isScrolled ? 'shadow-[0_4px_16px_-8px_rgba(0,0,0,0.25)]' : ''
        }`}
      >
        <div className="h-14 xl:h-15 flex items-center gap-3 xl:gap-4 text-sm w-[800px] xl:w-[940px] 2xl:w-[1060px] max-w-[94vw] justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {/* 双模式分段切换 */}
            <div className="inline-flex items-center p-0.5 rounded-lg border border-border bg-muted/40 shrink-0">
              <button
                type="button"
                onClick={() => setPracticeTab('spell_ipa')}
                className={`h-7 px-2.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  practiceTab === 'spell_ipa'
                    ? 'bg-background text-foreground font-medium shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                看词拼音标
              </button>
              <button
                type="button"
                onClick={() => setPracticeTab('write_words')}
                className={`h-7 px-2.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  practiceTab === 'write_words'
                    ? 'bg-background text-foreground font-medium shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                看音标写词
              </button>
            </div>

            <Select<PhoneticPracticeCategory>
              value={category}
              onChange={handleCategoryChange}
              options={categoryOptions}
            />

            {category !== 'all' && (
              <PhoneticSymbolMultiSelect
                key={category}
                symbols={categorySymbols}
                selectedIds={selectedSymbolIds}
                onApply={handleSelectedSymbolsApply}
              />
            )}

            <Tooltip content="前往音标学习页查看 48 个音标与示例" side="bottom">
              <Link
                href="/phonetics/learn"
                className="hidden md:inline-flex h-8 items-center gap-1.5 px-2 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors whitespace-nowrap"
              >
                <BookOpen className="size-3.5" />
                <span>音标表</span>
              </Link>
            </Tooltip>
          </div>

          <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
            {practiceTab === 'spell_ipa' && (
              <Select<PhoneticRoundSize>
                value={roundSize}
                onChange={handleRoundSizeChange}
                options={PHONETIC_ROUND_SIZE_OPTIONS}
              />
            )}

            <Select<'us' | 'uk'>
              value={phoneticPreference}
              onChange={setPhoneticPreference}
              options={ACCENT_OPTIONS}
            />

            <Tooltip content="重新随机洗牌出题" side="bottom">
              <button
                type="button"
                onClick={() => startNewRound(category, roundSize, selectedSymbolIds)}
                className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <Shuffle className="size-3.5" />
                <span className="hidden sm:inline">换一批</span>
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
        {practiceTab === 'spell_ipa' ? (
          <PhoneticStage
            key={`spell-${roundId}`}
            words={roundWords}
            activeIndex={activeWordIndex}
            isFinished={isWordRoundFinished}
            categoryLabel={currentCategoryLabel}
            onChangeIndex={setActiveWordIndex}
            onFinish={() => setIsWordRoundFinished(true)}
            onRestartRound={() => {
              setActiveWordIndex(0)
              setIsWordRoundFinished(false)
              setRoundId((id) => id + 1)
            }}
            onNextRandomRound={() => startNewRound(category, roundSize, selectedSymbolIds)}
          />
        ) : (
          <PhoneticWriteStage
            key={`write-${roundId}`}
            symbols={roundSymbols}
            activeIndex={activeSymbolIndex}
            onChangeIndex={setActiveSymbolIndex}
            onNextRandomRound={() => startNewRound(category, roundSize, selectedSymbolIds)}
          />
        )}
      </div>
    </div>
  )
}
