'use client'

import React from 'react'
import { Volume2 } from 'lucide-react'
import type { WordItem } from '@/types'
import { audioEngine } from '@/core/audioEngine'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

interface WordCardShellProps {
  word: WordItem
  phoneticPreference: 'us' | 'uk'
  remainingLoops?: number
  headerLeft?: React.ReactNode
  headerActions?: React.ReactNode
  showAudioButton?: boolean
  className?: string
  children: React.ReactNode
}

/** 学习卡、默写卡、查词卡顶部操作按钮的统一胶囊按钮样式 */
export const WORD_CARD_HEADER_BUTTON_CLASS =
  'h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors cursor-pointer select-none whitespace-nowrap'

const HEADER_CAPSULE_CLASS =
  'inline-flex h-9 items-center gap-0.5 rounded-full border border-border bg-card px-1 backdrop-blur-md shadow-[0_6px_18px_-12px_rgba(0,0,0,0.35)]'

/** 学习卡与默写卡共用的外壳：发音按钮与循环剩余次数角标 */
export function WordCardShell({
  word,
  phoneticPreference,
  remainingLoops = 1,
  headerLeft,
  headerActions,
  showAudioButton = true,
  className,
  children,
}: WordCardShellProps) {
  const loopCountSetting = useWorkspaceStore((s) => s.loopCountSetting)
  const totalLoops = Math.max(loopCountSetting, remainingLoops)
  const completedLoops = Math.max(0, totalLoops - remainingLoops)
  const hasHeaderLeft = Boolean(headerLeft) || totalLoops > 1
  const hasHeaderRight = Boolean(headerActions) || showAudioButton

  const speak = (e: React.MouseEvent) => {
    e.stopPropagation()
    audioEngine.playPronunciation(word.name, phoneticPreference)
  }

  return (
    <div
      className={`relative w-full h-full flex flex-col justify-between text-center select-none ${
        className || 'pt-5 pb-6 px-7 xl:pt-6 xl:pb-7 xl:px-10 2xl:pt-8 2xl:pb-8 2xl:px-12'
      }`}
    >
      {/* 顶部左侧胶囊：练习进度、模式切换与循环进度 */}
      {hasHeaderLeft && (
        <div className="absolute top-2 left-0 xl:top-3 h-9 flex items-center z-20 text-[13px] text-muted-foreground">
          {headerLeft && (
            <div className={`${HEADER_CAPSULE_CLASS} w-[148px] shrink-0`}>
              {headerLeft}
            </div>
          )}
          {totalLoops > 1 && (
            <div
              className={`flex items-center gap-1.5 ${headerLeft ? 'ml-2' : ''}`}
              title={
                remainingLoops === 0
                  ? `已完成 ${totalLoops} / ${totalLoops} 遍`
                  : `已完成 ${completedLoops} / ${totalLoops} 遍，还需再打 ${remainingLoops} 遍`
              }
              aria-label={`循环进度：已完成 ${completedLoops} / ${totalLoops} 遍`}
            >
              {Array.from({ length: totalLoops }, (_, i) => {
                const lit = i < completedLoops
                return (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      totalLoops >= 5 ? 'w-4' : 'w-6'
                    } ${
                      lit
                        ? 'bg-primary shadow-[0_0_8px_rgb(var(--primary-rgb)/0.55)]'
                        : 'bg-foreground/15'
                    }`}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* 顶部右侧胶囊：操作按钮与发音按钮 */}
      {hasHeaderRight && (
        <div className="absolute top-2 right-0 xl:top-3 h-9 flex items-center z-20">
          <div className={HEADER_CAPSULE_CLASS}>
            {headerActions}
            {showAudioButton && (
              <button
                onClick={speak}
                className="size-7 shrink-0 rounded-full text-muted-foreground hover:text-primary hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
                title="发音 (Ctrl+J)"
                aria-label="发音"
              >
                <Volume2 className="size-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {children}
    </div>
  )
}
