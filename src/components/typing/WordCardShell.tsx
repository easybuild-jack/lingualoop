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
      {/* 顶部左侧区域：练习进度、模式切换与循环进度横条；高度与右上角操作按钮对齐 */}
      <div className="absolute top-2 left-0 xl:top-3 h-8 flex items-center gap-3 z-20 text-[14px] text-muted-foreground">
        {headerLeft}
        {totalLoops > 1 && (
          <div
            className="flex items-center gap-1.5"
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

      <div className="absolute top-2 right-0 xl:top-3 flex items-center gap-1 z-20">
        {headerActions}
        {showAudioButton && (
          <button
            onClick={speak}
            className="size-9 rounded-md text-muted-foreground hover:text-primary hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
            title="发音 (Ctrl+J)"
            aria-label="发音"
          >
            <Volume2 className="size-4.5" />
          </button>
        )}
      </div>

      {children}
    </div>
  )
}
