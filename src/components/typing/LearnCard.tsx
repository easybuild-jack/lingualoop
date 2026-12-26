'use client'

import React, { useState } from 'react'
import { Scissors, Combine, Star, Mic, MicOff } from 'lucide-react'
import type { WordItem } from '@/types'
import { WordCardShell, WORD_CARD_HEADER_BUTTON_CLASS } from '@/components/typing/WordCardShell'
import { PracticeProgress } from '@/components/typing/PracticeProgress'
import { TypingLines } from '@/components/typing/TypingLines'
import { WordPronunciationPanel, type WordPracticeStep } from '@/components/typing/WordPronunciationPanel'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { DEFAULT_SHORTCUTS, formatShortcutDisplay } from '@/lib/shortcuts'
import { Tooltip } from '@/components/ui/Tooltip'
import { useEnsureAiWordSections, type AiWordSection } from '@/hooks/useEnsureAiWordSections'
import {
  WordHeadline,
  WordPhonetics,
  WordMeaning,
  WordContextPanels,
  type WordContextTab,
} from '@/components/word/WordDisplay'

interface LearnCardProps {
  word: WordItem
  currentInput: string
  hasTypo: boolean
  phoneticPreference: 'us' | 'uk'
  remainingLoops?: number
  /** 页面数据是否就绪，用于进度占位 */
  isReady?: boolean
  wordStepKey?: string
  speakBeforeSpell?: boolean
  pronunciationStep?: WordPracticeStep
  onToggleSpeakBeforeSpell?: () => void
  onProceedToSpell?: () => void
  onSkipPronunciation?: () => void
  onBackToSpeak?: () => void
}

/** 跟学单词页：上半区支持先跟读发音评分再跟打，下半区左右分栏展示例句/短语与构词 */
export function LearnCard({
  word: sourceWord,
  currentInput,
  hasTypo,
  phoneticPreference,
  remainingLoops = 1,
  isReady = true,
  wordStepKey = '',
  speakBeforeSpell = false,
  pronunciationStep = 'spell',
  onToggleSpeakBeforeSpell,
  onProceedToSpell,
  onSkipPronunciation,
  onBackToSpeak,
}: LearnCardProps) {
  const isSplit = useWorkspaceStore((s) => s.isCurrentWordSplit)
  const toggleSplit = useWorkspaceStore((s) => s.toggleCurrentWordSplit)
  const shortcuts = useWorkspaceStore((s) => s.shortcuts)
  const isErrorPracticeActive = useWorkspaceStore((s) => s.isErrorPracticeActive)
  const starredWordIds = useWorkspaceStore((s) => s.starredWordIds)
  const starCurrentWord = useWorkspaceStore((s) => s.starCurrentWord)
  const [contextTab, setContextTab] = useState<WordContextTab>('examples')
  const requestedSections: AiWordSection[] = [
    'core',
    'etymology',
    contextTab,
    ...(isSplit ? ['syllables' as const] : []),
  ]
  const word = useEnsureAiWordSections(sourceWord, requestedSections)

  const isStarred = Boolean(starredWordIds?.includes(word.id))
  const splitShortcutText = formatShortcutDisplay(shortcuts?.toggleSplit || DEFAULT_SHORTCUTS.toggleSplit)
  const starShortcutText = formatShortcutDisplay(shortcuts?.toggleStar || DEFAULT_SHORTCUTS.toggleStar)

  const modeToggleButton = onToggleSpeakBeforeSpell ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onToggleSpeakBeforeSpell()
      }}
      className={`${WORD_CARD_HEADER_BUTTON_CLASS} flex-1 justify-center ${
        speakBeforeSpell ? 'text-primary bg-primary/12 font-semibold' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
      }`}
      title={speakBeforeSpell ? '已开启「先跟读发音再拼写」（点击关闭）' : '点击开启「先跟读发音再拼写」'}
      aria-pressed={speakBeforeSpell}
    >
      {speakBeforeSpell ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
      <span>{speakBeforeSpell ? '先读后拼' : '仅拼写'}</span>
    </button>
  ) : null

  const headerActions = (
    <>
      <Tooltip
        content={isSplit ? `合并单词 (${splitShortcutText})` : `音节切分 (${splitShortcutText})`}
        side="bottom"
        align="end"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            toggleSplit()
          }}
          className={`${WORD_CARD_HEADER_BUTTON_CLASS} ${
            isSplit ? 'text-primary bg-primary/12 font-semibold' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          aria-label={isSplit ? `合并单词 (${splitShortcutText})` : `音节切分 (${splitShortcutText})`}
          aria-pressed={isSplit}
        >
          {isSplit ? <Combine className="size-3.5" /> : <Scissors className="size-3.5" />}
          <span>{isSplit ? '合并' : '音节'}</span>
          <kbd className="hidden sm:inline-flex items-center px-1 py-0.5 rounded bg-foreground/[0.06] border border-border/70 font-mono text-[10px] leading-none opacity-80">
            {splitShortcutText}
          </kbd>
        </button>
      </Tooltip>

      {!isErrorPracticeActive && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            starCurrentWord()
          }}
          className={`${WORD_CARD_HEADER_BUTTON_CLASS} ${
            isStarred ? 'text-amber-400 hover:text-amber-300 bg-amber-400/10' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          title={isStarred ? `已在生词本（点击或 ${starShortcutText} 移出）` : `一键加入生词本 (${starShortcutText})`}
          aria-label={isStarred ? '移出生词本' : '加入生词本'}
          aria-pressed={isStarred}
        >
          <Star className={`size-3.5 ${isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
          <span>{isStarred ? '已在生词本' : '加入生词本'}</span>
        </button>
      )}
    </>
  )

  return (
    <WordCardShell
      word={word}
      phoneticPreference={phoneticPreference}
      remainingLoops={remainingLoops}
      headerLeft={
        <>
          <PracticeProgress isReady={isReady} />
          {modeToggleButton}
        </>
      }
      headerActions={headerActions}
      showAudioButton={false}
      className="pt-[38px] xl:pt-[46px] pb-2"
    >
      <div>
        <WordHeadline word={word} isSplit={isSplit} phoneticPreference={phoneticPreference} />
        <WordPhonetics word={word} phoneticPreference={phoneticPreference} />
        {/* 释义：固定两行高度，避免释义换行时挤压跟打槽导致跳动 */}
        <div className="h-[56px] xl:h-[64px] shrink-0 flex items-center justify-center px-6 mt-1">
          <WordMeaning word={word} className="text-base xl:text-lg text-gray-200" />
        </div>

        {/* 固定高度交互槽位：跟读发音面板与四线三格拼写区严格等高，切换零跳动 */}
        <div className="h-[124px] xl:h-[132px] shrink-0 flex flex-col items-center justify-center">
          {speakBeforeSpell && onProceedToSpell && onSkipPronunciation && onBackToSpeak ? (
            <div className="w-full flex flex-col items-center justify-center">
              <WordPronunciationPanel
                key={wordStepKey}
                word={word}
                step={pronunciationStep}
                phoneticPreference={phoneticPreference}
                onProceedToSpell={onProceedToSpell}
                onSkipPronunciation={onSkipPronunciation}
                onBackToSpeak={onBackToSpeak}
              />
              {pronunciationStep === 'spell' && (
                <TypingLines target={word.name} currentInput={currentInput} hasTypo={hasTypo} />
              )}
            </div>
          ) : (
            <TypingLines target={word.name} currentInput={currentInput} hasTypo={hasTypo} />
          )}
        </div>
      </div>

      <WordContextPanels
        word={word}
        phoneticPreference={phoneticPreference}
        contextTab={contextTab}
        onContextTabChange={setContextTab}
        etymologyErrorText="构词分析失败，下次进入时将重新补全"
        spacingClass="mt-8 xl:mt-11"
      />
    </WordCardShell>
  )
}
