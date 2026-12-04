'use client'

import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessagesSquare, Search, Sparkles } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import { useSpeakingStore } from '@/store/useSpeakingStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { isChromelessRoute } from '@/lib/chromelessRoutes'
import { DEFAULT_SHORTCUTS, formatShortcutDisplay } from '@/lib/shortcuts'
import { triggerQuickLookupSpotlight } from '@/components/dictionary/QuickLookupSpotlight'
import { subscribeGenieDock, type GenieTargetSlot } from './useGenieEffect'

export function AiFloatingTrigger() {
  const { isOpen, toggleDrawer } = useAiAssistantStore()
  const speakingOpen = useSpeakingStore((s) => s.isOpen)
  const toggleSpeaking = useSpeakingStore((s) => s.toggle)
  const quickLookupShortcut = useWorkspaceStore(
    (s) => s.shortcuts?.quickLookup || DEFAULT_SHORTCUTS.quickLookup || 'Ctrl+K'
  )
  const pathname = usePathname()
  const [expanded, setExpanded] = useState(false)
  const [catchingSlot, setCatchingSlot] = useState<GenieTargetSlot | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // 订阅漏斗动画事件：任一浮窗吸入或涌出时，半圆自动张开迎接并高亮对应槽位
  useEffect(() => {
    return subscribeGenieDock((slot) => setCatchingSlot(slot))
  }, [])

  // 触屏点击外部自动收起
  useEffect(() => {
    if (!expanded) return
    const handleOutside = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setExpanded(false)
      }
    }
    document.addEventListener('pointerdown', handleOutside)
    return () => document.removeEventListener('pointerdown', handleOutside)
  }, [expanded])

  // 登录页等独立页面不展示右侧悬浮入口
  if (isChromelessRoute(pathname)) return null

  const shortcutLabel = formatShortcutDisplay(quickLookupShortcut)
  const isExpanded = expanded || catchingSlot !== null

  return (
    <div className="fixed right-0 top-1/2 -translate-y-1/2 z-40 pointer-events-none">
      <AnimatePresence initial={false}>
        {(!isOpen || catchingSlot === 'ai') && (
          <motion.div
            ref={containerRef}
            key="ai-floating-trigger"
            initial={{ x: '45%', opacity: 0, scale: 0.76 }}
            animate={{
              x: 0,
              opacity: 1,
              scale: 1,
              transition: {
                delay: catchingSlot ? 0 : 0.08,
                type: 'spring',
                stiffness: 420,
                damping: 26,
                mass: 0.65,
              },
            }}
            exit={{
              x: '60%',
              opacity: 0,
              scale: 0.8,
              transition: {
                duration: 0.14,
                ease: [0.32, 0.72, 0, 1],
              },
            }}
            onMouseEnter={() => setExpanded(true)}
            onMouseLeave={() => setExpanded(false)}
            onFocus={() => setExpanded(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setExpanded(false)
              }
            }}
            onClick={(e) => {
              // 触屏首次点击休眠小半圆时先展开，再点击具体扇区触发
              if (!expanded && !(e.target as HTMLElement).closest('button')) {
                setExpanded(true)
              }
            }}
            className="pointer-events-auto flex items-center justify-end pl-3 py-3"
          >
            {/* 严格几何正半圆（高 = 2 × 宽）：休眠 28×56 -> 展开 88×176（AI 助手 / 口语陪练 / 查译） */}
            <div
              tabIndex={isExpanded ? -1 : 0}
              className={`relative rounded-l-full border border-r-0 backdrop-blur-md overflow-hidden flex flex-col justify-center select-none outline-none focus-visible:ring-2 focus-visible:ring-primary/50 transition-[width,height,background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isExpanded
                  ? 'w-[88px] h-[176px] bg-sidebar/95 border-primary/40 shadow-[-8px_8px_28px_-6px_rgb(var(--primary-rgb)/0.3)]'
                  : 'w-[28px] h-[56px] bg-sidebar/90 border-border shadow-[-6px_6px_20px_-6px_rgba(0,0,0,0.22)] cursor-pointer'
              }`}
              role="region"
              aria-label="AI 助手、口语陪练与快速查译入口"
            >
              {/* 休眠态：小正半圆图标 */}
              <div
                aria-hidden={isExpanded}
                className={`absolute inset-0 flex items-center justify-center pl-1.5 transition-opacity duration-150 ${
                  isExpanded ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                <Sparkles className="size-4 text-primary" />
              </div>

              {/* 展开态：三段正半圆（上 AI 助手 / 中 口语陪练 / 下 查译） */}
              <div
                className={`h-full w-full flex flex-col transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isExpanded
                    ? 'opacity-100 scale-100 translate-x-0 pointer-events-auto'
                    : 'opacity-0 scale-90 translate-x-2 pointer-events-none'
                }`}
              >
                <button
                  type="button"
                  tabIndex={isExpanded ? 0 : -1}
                  onClick={() => {
                    setExpanded(false)
                    toggleDrawer()
                  }}
                  title="打开 AI 助手"
                  aria-label="打开 AI 助手"
                  className={`group flex-1 w-full flex flex-col items-center justify-end pb-2 pl-5 gap-0.5 cursor-pointer transition-colors ${
                    catchingSlot === 'ai'
                      ? 'bg-primary/20'
                      : 'hover:bg-primary/12 active:bg-primary/20'
                  }`}
                >
                  <Sparkles className="size-[17px] text-primary transition-transform duration-200 group-hover:scale-110" />
                  <span className="text-[11px] font-semibold leading-none text-foreground">AI 助手</span>
                </button>

                <div className="w-full h-px bg-border shrink-0" />

                <button
                  type="button"
                  tabIndex={isExpanded ? 0 : -1}
                  onClick={() => {
                    setExpanded(false)
                    toggleSpeaking()
                  }}
                  title={speakingOpen ? '关闭口语陪练' : '打开口语陪练'}
                  aria-label="口语陪练"
                  className={`group flex-1 w-full flex flex-col items-center justify-center pl-2.5 gap-0.5 cursor-pointer transition-colors ${
                    catchingSlot === 'speaking'
                      ? 'bg-primary/20 text-primary'
                      : speakingOpen
                        ? 'bg-primary/12 text-primary'
                        : 'hover:bg-primary/12 active:bg-primary/20'
                  }`}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <MessagesSquare
                      className={`size-[17px] transition-all duration-200 group-hover:scale-110 ${
                        speakingOpen || catchingSlot === 'speaking'
                          ? 'text-primary'
                          : 'text-muted-foreground group-hover:text-primary'
                      }`}
                    />
                    {speakingOpen && (
                      <span className="absolute -top-0.5 -right-1 size-1.5 rounded-full bg-primary" />
                    )}
                  </span>
                  <span
                    className={`text-[11px] leading-none transition-colors ${
                      speakingOpen || catchingSlot === 'speaking'
                        ? 'font-semibold text-primary'
                        : 'font-medium text-muted-foreground group-hover:text-foreground'
                    }`}
                  >
                    口语
                  </span>
                </button>

                <div className="w-full h-px bg-border shrink-0" />

                <button
                  type="button"
                  tabIndex={isExpanded ? 0 : -1}
                  onClick={() => {
                    setExpanded(false)
                    triggerQuickLookupSpotlight()
                  }}
                  title={`快速查译 (${shortcutLabel})`}
                  aria-label={`快速查译 (${shortcutLabel})`}
                  className={`group flex-1 w-full flex flex-col items-center justify-start pt-2 pl-5 gap-0.5 cursor-pointer transition-colors ${
                    catchingSlot === 'lookup'
                      ? 'bg-primary/20'
                      : 'hover:bg-primary/12 active:bg-primary/20'
                  }`}
                >
                  <Search
                    className={`size-[16px] transition-all duration-200 group-hover:scale-110 ${
                      catchingSlot === 'lookup'
                        ? 'text-primary'
                        : 'text-muted-foreground group-hover:text-primary'
                    }`}
                  />
                  <span
                    className={`text-[11px] leading-none transition-colors ${
                      catchingSlot === 'lookup'
                        ? 'font-semibold text-primary'
                        : 'font-medium text-muted-foreground group-hover:text-foreground'
                    }`}
                  >
                    查译
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
