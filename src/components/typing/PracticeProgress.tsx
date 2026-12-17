'use client'

import React from 'react'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { Tooltip } from '@/components/ui/Tooltip'

interface PracticeProgressProps {
  /** 页面数据是否就绪；未就绪时显示占位符 */
  isReady?: boolean
  className?: string
  /** 悬浮提示的弹出方向，顶部进度条向下弹，底部进度条向上弹 */
  tooltipSide?: 'top' | 'bottom'
}

/** 练习进度条：悬停或聚焦时用文字提示 `6 / 202 单词`；错词攻坚默写时显示已消灭数量 */
export function PracticeProgress({ isReady = true, className = '', tooltipSide = 'bottom' }: PracticeProgressProps) {
  const activeWordIndex = useWorkspaceStore((s) => s.activeWordIndex)
  const currentLoadedWords = useWorkspaceStore((s) => s.currentLoadedWords)
  const isErrorPracticeActive = useWorkspaceStore((s) => s.isErrorPracticeActive)
  const conqueredErrorWordIds = useWorkspaceStore((s) => s.conqueredErrorWordIds)
  const mode = useWorkspaceStore((s) => s.mode)
  const isUnitLoading = useWorkspaceStore((s) => s.isUnitLoading)

  const total = currentLoadedWords.length || 20
  const currentNum = Math.min(activeWordIndex + 1, total)
  const isDictationError = isErrorPracticeActive && mode === 'dictation'
  const isPreparing = !isReady || isUnitLoading
  const currentValue = isDictationError ? (conqueredErrorWordIds?.length || 0) : currentNum
  const percent = isPreparing
    ? 0
    : total > 0
      ? Math.min(100, Math.max(0, (currentValue / total) * 100))
      : 0
  const progressText = isPreparing
    ? '正在加载进度…'
    : `${currentValue} / ${total} ${isDictationError ? '已消灭' : '单词'}`
  const radius = 15.5
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - percent / 100)

  return (
    <Tooltip content={progressText} side={tooltipSide} align="start" className={className}>
      <div
        role="progressbar"
        aria-label="练习进度"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={isPreparing ? 0 : currentValue}
        aria-valuetext={progressText}
        tabIndex={0}
        className="flex h-7 w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        <svg viewBox="0 0 36 36" className="size-6 shrink-0 -rotate-90" aria-hidden="true">
          <circle
            cx="18"
            cy="18"
            r={radius}
            fill="none"
            strokeWidth="3.5"
            stroke="currentColor"
            className="text-foreground/15"
          />
          <circle
            cx="18"
            cy="18"
            r={radius}
            fill="none"
            strokeWidth="3.5"
            strokeLinecap="round"
            stroke="currentColor"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="text-primary transition-[stroke-dashoffset] duration-300 ease-out"
          />
        </svg>
      </div>
    </Tooltip>
  )
}
