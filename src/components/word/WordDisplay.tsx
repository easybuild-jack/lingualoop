'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Volume2 } from 'lucide-react'
import type { WordItem } from '@/types'
import { splitIntoMorphemes, resolveSyllables } from '@/lib/syllables'
import { splitIntoGraphemes, type GraphemeKind, type GraphemeSegment } from '@/lib/graphemes'
import { resolveSyllablePhones, type SyllableAccent } from '@/lib/syllableAudio'
import { listPhonetics, formatMeaningText, mergePosList } from '@/lib/wordDisplay'
import { getWordExamples, getWordEtymologyExtras } from '@/lib/wordExamples'
import { audioEngine } from '@/core/audioEngine'
import { InteractiveSentence } from '@/components/sentence/InteractiveSentence'
import { WordLookupModal } from '@/components/dictionary/WordLookupModal'

export type WordContextTab = 'examples' | 'phrases'

/** 单词页右上角的文字型操作按钮（音节、修改、生词本） */
export const WORD_HEADER_BUTTON_CLASS =
  'h-8 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[14px] transition-colors cursor-pointer select-none'

/** 长单词按字数降档，避免撑破版心；切分态因带卡片边框与下方小音标，字号顺势收半档以严格保持与整词同高 */
export function wordSizeClass(length: number, isSplit: boolean = false) {
  if (isSplit) {
    if (length <= 8) return 'text-[2.75rem] sm:text-[3.5rem] xl:text-[4.25rem] 2xl:text-[4.75rem]'
    if (length <= 12) return 'text-[2.25rem] sm:text-[3rem] xl:text-[3.5rem] 2xl:text-[4rem]'
    return 'text-[1.75rem] sm:text-[2.25rem] xl:text-[2.75rem] 2xl:text-[3.25rem]'
  }
  if (length <= 8) return 'text-6xl sm:text-7xl xl:text-8xl 2xl:text-[6.5rem]'
  if (length <= 12) return 'text-5xl sm:text-6xl xl:text-7xl 2xl:text-[5rem]'
  return 'text-4xl sm:text-5xl xl:text-6xl 2xl:text-[3.75rem]'
}

/** 四类字母组合在界面上共用一套黄色，不按类别再分色 */
const COMBO_KINDS = new Set<GraphemeKind>([
  'vowel-team',
  'r-controlled',
  'consonant-digraph',
  'suffix-chunk',
])
const COMBO_TONES = ['text-accent', 'text-[#FDE68A]']

function isCombo(segment: GraphemeSegment | undefined): boolean {
  return segment !== undefined && COMBO_KINDS.has(segment.kind)
}

function comboToneIndex(segments: GraphemeSegment[], index: number): number {
  let run = 0
  for (let i = index - 1; i >= 0 && isCombo(segments[i]); i--) run++
  return run % COMBO_TONES.length
}

function segmentClass(segments: GraphemeSegment[], index: number): string | undefined {
  const segment = segments[index]
  if (segment?.kind === 'silent-e' || segment?.kind === 'silent') {
    return 'text-gray-500'
  }
  if (!isCombo(segment)) {
    return segment.kind === 'vowel' ? 'text-primary' : undefined
  }
  return COMBO_TONES[comboToneIndex(segments, index)]
}

/** 逐段渲染单词：固定发音的字母组合整组标黄，落单的元音标主色，辅音沿用正文色，哑音标灰 */
function MarkedWord({ word }: { word: WordItem }) {
  const segments = splitIntoGraphemes(word.name, resolveSyllables(word), word.silentIndices)
  return (
    <>
      {segments.map((segment, index) => (
        <span key={index} className={segmentClass(segments, index)}>
          {segment.text}
        </span>
      ))}
    </>
  )
}

/** 按音节切分逐段渲染单词：独立圆角音节卡 + 逐节高亮同步 + 整词拼读光束扫过 + 单节点读 */
function MarkedSplitWord({
  word,
  syllables,
  syllablePhones,
  activeSyllableIndex,
  isBlendingWholeWord,
  onSyllableClick,
}: {
  word: WordItem
  syllables: string[]
  syllablePhones: string[] | null
  activeSyllableIndex: number | null
  isBlendingWholeWord: boolean
  onSyllableClick: (index: number) => void
}) {
  const allSegments = splitIntoGraphemes(word.name, syllables, word.silentIndices)
  let currentOffset = 0
  const syllableGroups: GraphemeSegment[][] = []

  for (const syl of syllables) {
    const sylLen = syl.length
    let accumulated = 0
    const currentSylSegments: GraphemeSegment[] = []

    while (currentOffset < allSegments.length && accumulated < sylLen) {
      const seg = allSegments[currentOffset]
      currentSylSegments.push(seg)
      accumulated += seg.text.length
      currentOffset++
    }
    syllableGroups.push(currentSylSegments)
  }

  return (
    <span className="relative inline-flex flex-nowrap items-center justify-center gap-2 sm:gap-2.5">
      {syllableGroups.map((group, sIdx) => {
        const isActive = activeSyllableIndex === sIdx
        const ipa = syllablePhones?.[sIdx]
        return (
          <button
            key={sIdx}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSyllableClick(sIdx)
            }}
            title={ipa ? `点击朗读音节 /${ipa}/` : `点击朗读「${syllables[sIdx]}」`}
            className={`inline-flex flex-col items-center justify-center rounded-2xl border-2 transition-all duration-200 cursor-pointer select-none leading-none ${
              ipa ? 'px-2.5 sm:px-3.5 pt-1 pb-1.5 sm:pt-1.5 sm:pb-2' : 'px-2.5 sm:px-3.5 py-1.5 sm:py-2'
            } ${
              isActive
                ? 'border-accent bg-accent/12 shadow-[0_0_24px_rgba(254,188,46,0.24)] scale-[1.03]'
                : isBlendingWholeWord
                  ? 'border-accent/45 bg-accent/8'
                  : 'border-transparent bg-muted/55 hover:bg-muted/85 hover:border-foreground/15'
            }`}
          >
            <span className="inline-flex items-baseline leading-none">
              {group.map((segment, index) => (
                <span key={index} className={segmentClass(group, index)}>
                  {segment.text}
                </span>
              ))}
            </span>
            {ipa && (
              <span
                className={`mt-1 font-serif text-[11px] sm:text-xs xl:text-sm tracking-normal leading-none transition-colors ${
                  isActive || isBlendingWholeWord
                    ? 'text-accent font-medium'
                    : 'text-muted-foreground/85'
                }`}
              >
                /{ipa}/
              </span>
            )}
          </button>
        )
      })}

      {/* 整词拼读合读时：一道流光光束从左到右横扫所有音节卡片（独立 overflow-hidden 层，不裁切卡片外发光与缩放） */}
      {isBlendingWholeWord && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-2xl syllable-blend-beam"
        />
      )}
    </span>
  )
}

/** 衬线大字单词，按拼读规则着色，可切换音节切分并同步逐节自然拼读 */
export function WordHeadline({
  word,
  isSplit,
  phoneticPreference = 'us',
}: {
  word: WordItem
  isSplit: boolean
  phoneticPreference?: SyllableAccent
}) {
  const [activeSyllableIndex, setActiveSyllableIndex] = useState<number | null>(null)
  const [isBlendingWholeWord, setIsBlendingWholeWord] = useState(false)
  const prevSplitRef = useRef(isSplit)
  const prevWordIdRef = useRef(word.id)
  const singleClickSeqRef = useRef(0)

  const syllables = useMemo(() => resolveSyllables(word), [word])
  const syllablePhones = useMemo(
    () => resolveSyllablePhones(word, phoneticPreference, syllables),
    [word, phoneticPreference, syllables]
  )

  useEffect(() => {
    const wordChanged = prevWordIdRef.current !== word.id
    const wasSplit = prevSplitRef.current
    const justEnteredSplit = isSplit && !wasSplit
    prevSplitRef.current = isSplit
    prevWordIdRef.current = word.id

    // 仅在之前处于切分态（退出切分或切词）时才取消音节播放，绝不干扰未切分时的整词自动发音
    if (wasSplit && (!isSplit || wordChanged)) {
      audioEngine.cancelSyllablePlayback()
      setActiveSyllableIndex(null)
      setIsBlendingWholeWord(false)
    }

    // 点击「音节」按钮进入切分态时，自动执行：逐节高亮读 → 光束扫过整词合读
    if (justEnteredSplit && syllablePhones && syllables.length >= 2) {
      void audioEngine.playSyllableBlend({
        word: word.name,
        syllables,
        syllablePhones,
        accent: phoneticPreference,
        onActiveIndexChange: setActiveSyllableIndex,
        onWholeWordBlendChange: setIsBlendingWholeWord,
      })
    }
  }, [isSplit, word.id, word.name, syllables, syllablePhones, phoneticPreference])

  useEffect(() => {
    return () => {
      audioEngine.cancelSyllablePlayback()
    }
  }, [])

  const handleSyllableClick = (index: number) => {
    const seq = ++singleClickSeqRef.current
    setIsBlendingWholeWord(false)
    const ipa = syllablePhones?.[index]
    if (!ipa) {
      // 无音节 IPA 数据时优雅降级为整词慢速清晰朗读，绝不乱读裸片段
      setActiveSyllableIndex(index)
      void audioEngine.playPronunciationOnce(word.name, phoneticPreference, 0.8).finally(() => {
        if (singleClickSeqRef.current === seq) setActiveSyllableIndex(null)
      })
      return
    }

    setActiveSyllableIndex(index)
    void audioEngine
      .playSyllableIpa(ipa, phoneticPreference, syllables[index])
      .finally(() => {
        if (singleClickSeqRef.current === seq) {
          setActiveSyllableIndex(null)
        }
      })
  }

  return (
    <div className="h-20 sm:h-24 xl:h-28 2xl:h-30 shrink-0 flex items-center justify-center">
      <h2
        className={`${wordSizeClass(word.name.length, isSplit)} font-serif font-normal tracking-tight text-white leading-none`}
      >
        {isSplit ? (
          <MarkedSplitWord
            word={word}
            syllables={syllables}
            syllablePhones={syllablePhones}
            activeSyllableIndex={activeSyllableIndex}
            isBlendingWholeWord={isBlendingWholeWord}
            onSyllableClick={handleSyllableClick}
          />
        ) : (
          <MarkedWord word={word} />
        )}
      </h2>
    </div>
  )
}

/** 音标行：点击播放对应口音 */
export function WordPhonetics({
  word,
  phoneticPreference,
}: {
  word: WordItem
  phoneticPreference: 'us' | 'uk'
}) {
  const phonetics = listPhonetics(word)
  return (
    <div className="h-9 mt-2 flex items-center justify-center gap-x-4 xl:gap-x-6">
      {phonetics.map((entry) => (
        <button
          key={entry.label ?? 'single'}
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            audioEngine.playPronunciation(
              word.name,
              entry.label === '英' ? 'uk' : entry.label === '美' ? 'us' : phoneticPreference
            )
          }}
          className="group h-9 inline-flex items-center gap-2 px-2.5 rounded-md hover:bg-muted transition-colors cursor-pointer select-none"
          title={`点击播放 ${entry.label ? `${entry.label}音` : ''}读音 (Ctrl+J)`}
        >
          {entry.label && <span className="text-xs text-muted-foreground">{entry.label}</span>}
          <span className="font-serif text-lg xl:text-xl text-gray-300 group-hover:text-white transition-colors leading-none">
            {entry.text}
          </span>
          <Volume2 className="size-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
        </button>
      ))}
    </div>
  )
}

/** 释义行：词性用衬线斜体弱化，释义正文居中；字号与颜色由调用方给出 */
export function WordMeaning({ word, className = '' }: { word: WordItem; className?: string }) {
  const mergedPosList = mergePosList(word.posList)
  return (
    <p className={`line-clamp-2 leading-relaxed text-center max-w-3xl ${className}`}>
      {mergedPosList.length
        ? mergedPosList.map((p, i) => (
            <span key={i} className={i > 0 ? 'ml-5' : undefined}>
              {p.pos && p.pos !== 'other' && (
                <i className="font-serif text-muted-foreground mr-1.5">{p.pos}</i>
              )}
              {p.means.join('；')}
            </span>
          ))
        : formatMeaningText(word)}
    </p>
  )
}

/** 单词页骨架：版式与真实单词页一致，左上角显示当前状态 */
export function WordLayoutSkeleton({
  status,
  showTypingLines = false,
}: {
  status?: React.ReactNode
  showTypingLines?: boolean
}) {
  return (
    <div className="relative w-full h-full flex flex-col select-none pt-12 xl:pt-14 pb-2 overflow-hidden">
      {status && (
        <div className="absolute top-3 left-0 xl:top-4 flex items-center gap-2 text-[14px] text-muted-foreground">
          {status}
        </div>
      )}

      <div className="flex flex-col items-center animate-pulse">
        <div className="h-20 sm:h-24 xl:h-28 2xl:h-30 flex items-center">
          <div className="h-14 xl:h-16 w-64 xl:w-80 rounded-lg bg-muted" />
        </div>
        <div className="mt-2 h-9 flex items-center">
          <div className="h-5 w-32 rounded bg-muted" />
        </div>
        <div className="mt-1 min-h-[48px] xl:min-h-[56px] flex items-center">
          <div className="h-4 w-72 rounded bg-muted" />
        </div>
        {showTypingLines && (
          <div className="mt-3 xl:mt-4 w-full max-w-xl h-16 sm:h-18 xl:h-20 flex flex-col justify-between py-1.5">
            {[0, 1, 2, 3].map((line) => (
              <div key={line} className="border-b border-foreground/10" />
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-12 mt-5 xl:mt-7 border-t border-border flex-1 min-h-0 animate-pulse">
        <div className="col-span-8 pt-5 pr-8 space-y-5">
          <div className="h-4 w-20 rounded bg-muted" />
          {[0, 1].map((item) => (
            <div key={item} className="space-y-2">
              <div className="h-5 w-11/12 rounded bg-muted" />
              <div className="h-4 w-2/3 rounded bg-muted" />
            </div>
          ))}
        </div>
        <div className="col-span-4 pt-5 pl-8 border-l border-border space-y-3">
          <div className="h-4 w-12 rounded bg-muted" />
          <div className="h-7 w-3/5 rounded bg-muted" />
          <div className="h-4 w-4/5 rounded bg-muted" />
        </div>
      </div>
    </div>
  )
}

interface WordContextPanelsProps {
  word: WordItem
  phoneticPreference: 'us' | 'uk'
  contextTab: WordContextTab
  onContextTabChange: (tab: WordContextTab) => void
  etymologyErrorText: string
  /** 与上方单词区的间距，练习页可加大以拉开层次 */
  spacingClass?: string
}

/** 下半区：左侧例句/短语，右侧构词；采用柔和无压迫感的轻底色双区块，弱化生硬分割线 */
export function WordContextPanels({
  word,
  phoneticPreference,
  contextTab,
  onContextTabChange,
  etymologyErrorText,
  spacingClass = 'mt-5 xl:mt-7',
}: WordContextPanelsProps) {
  const [speakingSentenceIdx, setSpeakingSentenceIdx] = useState<number | null>(null)
  const [lookupWordInfo, setLookupWordInfo] = useState<{
    word: string
    sentenceEn: string
    sentenceCn?: string
    targetRect?: DOMRect
  } | null>(null)

  const morphemes = splitIntoMorphemes(word)
  const etymologyStatus = word.aiSections?.etymology
  const examples =
    word.examples?.length
      ? word.examples
      : word.aiSections?.examples
        ? []
        : getWordExamples(word)
  const phrases = word.phrases || []
  const contextItems = contextTab === 'examples' ? examples : phrases
  const contextStatus =
    contextTab === 'examples' ? word.aiSections?.examples : word.aiSections?.phrases
  const contextLabel = contextTab === 'examples' ? '例句' : '短语'
  const { origin, derivation } =
    !etymologyStatus || etymologyStatus === 'ready' ? getWordEtymologyExtras(word) : {}

  const handlePlaySentence = (sentence: string, idx: number) => {
    setSpeakingSentenceIdx(idx)
    audioEngine.playSentence(sentence, phoneticPreference, () => {
      setSpeakingSentenceIdx((current) => (current === idx ? null : current))
    })
  }

  return (
    <div className={`grid grid-cols-12 gap-4 xl:gap-5 ${spacingClass} flex-1 min-h-0 text-left`}>
      {/* 左侧：例句 / 短语柔和区块 */}
      <section className="col-span-8 rounded-2xl bg-card/75 border border-border/60 px-4 py-3.5 xl:px-5 xl:py-4 flex flex-col min-h-0 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-muted/80"
            role="tablist"
            aria-label="语境内容"
          >
            {([
              ['examples', '例句'],
              ['phrases', '短语'],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={contextTab === tab}
                onClick={() => onContextTabChange(tab)}
                className={`px-3 py-1 text-xs xl:text-[13px] rounded-md transition-all cursor-pointer ${
                  contextTab === tab
                    ? 'bg-background text-foreground font-medium shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            {contextStatus === 'pending'
              ? '生成中…'
              : contextStatus === 'error'
                ? '生成失败'
                : contextItems.length > 0
                  ? `${contextItems.length} 条 · 点击单词可查词`
                  : null}
          </span>
        </div>

        <div
          className={`min-h-0 flex-1 overflow-y-auto pr-1 mt-2.5 custom-scrollbar ${
            contextTab === 'phrases' ? 'grid grid-cols-2 content-start gap-2.5' : 'space-y-1.5'
          }`}
        >
          {contextStatus === 'pending' ? (
            <div className="col-span-2 space-y-3 pt-2 animate-pulse" aria-label="AI 语境内容生成中">
              {[0, 1].map((item) => (
                <div key={item} className="rounded-xl bg-muted/40 p-3 space-y-2">
                  <div className="h-4 w-11/12 rounded bg-muted" />
                  <div className="h-3.5 w-2/3 rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : contextStatus === 'error' ? (
            <div className="col-span-2 h-full flex items-center justify-center py-6 text-sm text-muted-foreground">
              {contextLabel}生成失败
            </div>
          ) : contextItems.length === 0 ? (
            <div className="col-span-2 h-full flex items-center justify-center py-6 text-sm text-muted-foreground">
              暂无{contextTab === 'examples' ? '例句' : '常用短语'}
            </div>
          ) : (
            contextItems.map((item, idx) => {
              const isPlaying = speakingSentenceIdx === idx
              return (
                <div
                  key={idx}
                  className={`group rounded-xl transition-colors ${
                    contextTab === 'phrases'
                      ? 'flex items-start justify-between gap-2 px-3 py-2.5 bg-muted/40 hover:bg-muted/70'
                      : 'grid grid-cols-[1.5rem_1fr_auto] items-start gap-x-2.5 px-2.5 py-2.5 hover:bg-muted/45'
                  }`}
                >
                  {contextTab === 'examples' && (
                    <span
                      className={`mt-0.5 size-5 rounded-full text-[11px] font-mono tabular-nums flex items-center justify-center shrink-0 transition-colors ${
                        isPlaying
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-primary/10 text-primary'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <InteractiveSentence
                      sentence={item.en}
                      wordName={word.name}
                      sentenceCn={item.cn}
                      onWordClick={(clickedWord, en, cn, rect) => {
                        setLookupWordInfo({ word: clickedWord, sentenceEn: en, sentenceCn: cn, targetRect: rect })
                      }}
                    />
                    <p className="text-[13.5px] xl:text-sm text-muted-foreground leading-relaxed mt-0.5">
                      {item.cn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handlePlaySentence(item.en, idx)
                    }}
                    className={`size-7 rounded-lg transition-colors cursor-pointer flex items-center justify-center shrink-0 ${
                      isPlaying
                        ? 'text-primary bg-primary/12 animate-pulse'
                        : 'text-muted-foreground/60 hover:text-foreground hover:bg-muted'
                    }`}
                    title={`朗读${contextLabel}`}
                    aria-label={`朗读${contextLabel}`}
                  >
                    <Volume2 className="size-3.5" />
                  </button>
                </div>
              )
            })
          )}
        </div>
      </section>

      {/* 右侧：构词记忆柔和区块 */}
      <section className="col-span-4 rounded-2xl bg-card/75 border border-border/60 px-4 py-3.5 xl:px-5 xl:py-4 flex flex-col min-h-0 backdrop-blur-md">
        <div className="flex items-center justify-between h-7 shrink-0">
          <span className="text-xs xl:text-[13px] font-medium text-foreground/85">构词拆解</span>
          {etymologyStatus === 'pending' && (
            <span className="text-xs text-muted-foreground">分析中…</span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar mt-2.5">
          {etymologyStatus === 'pending' ? (
            <div className="space-y-3 pt-1 animate-pulse" aria-label="AI 构词分析中">
              <div className="flex gap-2">
                <div className="h-11 w-16 rounded-xl bg-muted" />
                <div className="h-11 w-14 rounded-xl bg-muted" />
              </div>
              <div className="h-3.5 w-11/12 rounded bg-muted" />
              <div className="h-3.5 w-3/4 rounded bg-muted" />
            </div>
          ) : etymologyStatus === 'error' ? (
            <p className="pt-1 text-sm text-muted-foreground leading-relaxed">{etymologyErrorText}</p>
          ) : morphemes.length > 0 ? (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {morphemes.map((morpheme, index) => (
                  <React.Fragment key={index}>
                    {index > 0 && (
                      <span className="font-serif text-base text-muted-foreground/50 leading-none">+</span>
                    )}
                    <span
                      className={`flex flex-col gap-0.5 px-2.5 py-1.5 rounded-xl border min-w-0 ${
                        morpheme.role === 'root'
                          ? 'bg-primary/10 border-primary/25'
                          : 'bg-muted/50 border-border/60'
                      }`}
                    >
                      <span
                        className={`font-serif text-lg xl:text-xl leading-none ${
                          morpheme.role === 'root' ? 'text-primary font-medium' : 'text-gray-100'
                        }`}
                      >
                        {morpheme.text}
                      </span>
                      {morpheme.meaning && (
                        <span className="text-[11px] text-muted-foreground leading-tight">{morpheme.meaning}</span>
                      )}
                    </span>
                  </React.Fragment>
                ))}
              </div>

              {derivation && (
                <p className="mt-3.5 text-sm xl:text-[15px] text-gray-300 leading-relaxed">{derivation}</p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {origin && <p className="text-sm xl:text-[15px] text-gray-300 leading-relaxed">{origin}</p>}
              {derivation && (
                <p className="text-sm xl:text-[15px] text-gray-300 leading-relaxed">{derivation}</p>
              )}
            </div>
          )}
        </div>
      </section>

      {lookupWordInfo && (
        <WordLookupModal
          isOpen={Boolean(lookupWordInfo)}
          onClose={() => setLookupWordInfo(null)}
          wordQuery={lookupWordInfo.word}
          targetRect={lookupWordInfo.targetRect}
        />
      )}
    </div>
  )
}
