'use client'

import React from 'react'
import { Delete, RotateCcw, Check, Volume2 } from 'lucide-react'
import type { PhoneticPracticeItem } from '@/lib/phoneticPractice'
import { formatShortcutDisplay, DEFAULT_SHORTCUTS } from '@/lib/shortcuts'
import { InlineIpaKeyboard } from '@/components/typing/InlineIpaKeyboard'
import { WORD_HEADER_BUTTON_CLASS } from '@/components/word/WordDisplay'
import { renderHighlightedWord } from '@/components/phonetics-learn/IpaMatrixView'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

interface PhoneticCardProps {
  item: PhoneticPracticeItem
  currentIndex: number
  total: number
  input: string
  isPassed: boolean
  isError: boolean
  isPeeking: boolean
  onPeekChange: (active: boolean) => void
  onAppendSymbol: (symbol: string) => void
  onBackspace: () => void
  onClear: () => void
  onSubmit: () => void
  onPlayAudio: () => void
}

function cleanPhoneticDisplay(raw?: string): string {
  if (!raw) return ''
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, '')
  return trimmed ? `/${trimmed}/` : ''
}

const GHOST_ACTION_CLASS =
  'h-8 px-2 rounded-md inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors cursor-pointer'

/**
 * 默写音标卡片（基于音标学习示例词池）：
 * 根据当前【英文单词】、【读音】与【中文释义】，点选下方音标拼出读音。
 */
export function PhoneticCard({
  item,
  currentIndex,
  total,
  input,
  isPassed,
  isError,
  isPeeking,
  onPeekChange,
  onAppendSymbol,
  onBackspace,
  onClear,
  onSubmit,
  onPlayAudio,
}: PhoneticCardProps) {
  const shortcuts = useWorkspaceStore((s) => s.shortcuts)
  const peekKey = formatShortcutDisplay(shortcuts?.peekHint || DEFAULT_SHORTCUTS.peekHint)
  const replayKey = formatShortcutDisplay(shortcuts?.replayAudio || DEFAULT_SHORTCUTS.replayAudio)

  const peekHandlers = {
    onPointerDown: () => onPeekChange(true),
    onPointerUp: () => onPeekChange(false),
    onPointerLeave: () => onPeekChange(false),
  }

  const showHint = isPeeking || isPassed

  return (
    <div className="relative w-full h-full flex flex-col justify-between text-center select-none pt-10 xl:pt-12 pb-3">
      {/* 顶部左侧：当前进度与音标分类 */}
      <div className="absolute top-2 left-0 xl:top-3 h-8 flex items-center gap-3 z-20 text-[14px] text-muted-foreground">
        <div className="flex items-baseline gap-1.5 tabular-nums whitespace-nowrap">
          <span className="text-foreground font-medium">
            {Math.min(currentIndex + 1, total)} / {total}
          </span>
          <span className="text-muted-foreground">单词</span>
        </div>
        <span className="text-xs px-2 py-0.5 rounded bg-muted/70 text-muted-foreground">
          {item.categoryLabel}
        </span>
      </div>

      {/* 顶部右侧：按住偷看 + 发音按钮 */}
      <div className="absolute top-2 right-0 xl:top-3 flex items-center gap-1 z-20">
        <button
          type="button"
          {...peekHandlers}
          className={`${WORD_HEADER_BUTTON_CLASS} ${
            isPeeking ? 'text-accent bg-accent/10' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          title="按住鼠标或按快捷键偷看音标"
        >
          {isPeeking ? '正在偷看' : '按住偷看'}
          <kbd className="font-mono text-[11px] opacity-70">{peekKey}</kbd>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onPlayAudio()
          }}
          className="size-9 rounded-md text-muted-foreground hover:text-primary hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
          title={`发音 (${replayKey})`}
          aria-label="发音"
        >
          <Volume2 className="size-4.5" />
        </button>
      </div>

      <div className="flex flex-col h-full justify-between gap-3">
        {/* 线索：英文单词 + 偷看音标 + 中文释义 */}
        <div className="text-center">
          <h2 className="font-serif text-4xl sm:text-5xl xl:text-[56px] text-white leading-tight">
            {showHint ? renderHighlightedWord(item.word, item.highlight) : item.word}
          </h2>

          {/* 音标占位行：高度固定，展开与收起不引起抖动 */}
          <div className="h-8 mt-1 flex items-center justify-center">
            {showHint ? (
              <div className="flex items-baseline gap-3 animate-in fade-in-50 duration-100">
                <span className="font-serif text-lg xl:text-xl text-accent">
                  {cleanPhoneticDisplay(item.phonetic)}
                </span>
                <span className="text-xs text-muted-foreground">
                  <span className="phonics-highlight font-serif text-sm">{item.highlight}</span> 发{' '}
                  <span className="font-serif text-sm text-foreground">/{item.symbol}/</span>
                </span>
              </div>
            ) : (
              <button
                type="button"
                {...peekHandlers}
                className="h-7 px-2 rounded-md text-xs text-muted-foreground/70 hover:text-foreground hover:bg-muted transition-colors cursor-pointer select-none"
                title="按住鼠标或按快捷键偷看音标"
              >
                按住 {peekKey} 偷看音标
              </button>
            )}
          </div>

          <p className="mt-1 mx-auto px-4 text-sm xl:text-base text-gray-300">{item.meaning}</p>
        </div>

        {/* 默写回显：下划线输入行 + 右侧操作 */}
        <div className="w-full max-w-2xl mx-auto">
          <div
            className={`h-14 flex items-center gap-3 border-b-2 transition-colors ${
              isPassed
                ? 'border-emerald-500'
                : isError
                  ? 'border-destructive animate-shake'
                  : 'border-primary/50'
            }`}
          >
            <div className="flex-1 min-w-0 flex items-center">
              {input ? (
                <span
                  className={`font-serif text-2xl xl:text-3xl truncate leading-tight ${
                    isPassed ? 'text-emerald-300' : isError ? 'text-destructive' : 'text-white'
                  }`}
                >
                  /{input}/
                </span>
              ) : (
                <span className="text-sm text-muted-foreground/70 truncate select-none">
                  点选下方音标拼出读音，按 Enter 校验
                </span>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onBackspace}
                disabled={!input || isPassed}
                className={GHOST_ACTION_CLASS}
                title="退格删除最后一个音标符号"
              >
                <Delete className="size-4" />
                <span className="hidden sm:inline">退格</span>
              </button>
              <button
                type="button"
                onClick={onClear}
                disabled={!input || isPassed}
                className={GHOST_ACTION_CLASS}
                title="清空已录入音标"
              >
                <RotateCcw className="size-3.5" />
                <span className="hidden sm:inline">清空</span>
              </button>
              <button
                type="button"
                onClick={onSubmit}
                disabled={!input || isPassed}
                className="ml-1.5 h-8 px-3 rounded-md bg-primary hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0C0E] text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                title="校验音标 (Enter)"
              >
                <Check className="size-3.5" />
                校验
              </button>
            </div>
          </div>
        </div>

        <InlineIpaKeyboard onSelectSymbol={onAppendSymbol} />
      </div>
    </div>
  )
}
