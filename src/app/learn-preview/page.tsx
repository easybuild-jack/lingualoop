'use client'

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Library,
  BookMarked,
  Settings,
  GraduationCap,
  PenLine,
  Sprout,
  SpellCheck,
  Languages,
  Headphones,
  BookOpenText,
  Mic,
  MicOff,
  PanelBottom,
  PanelLeft,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Scissors,
  Combine,
  Star,
  Volume2,
  Sparkles,
} from 'lucide-react'
import { DictionaryIcon, PhoneticLearnIcon } from '@/components/layout/NavIcons'
import { MOCK_WORDS, type MockWord } from './mockWords'
import './learn-preview.css'

type BgTheme = 'slate-dark' | 'oxford-dark' | 'video-pink' | 'soft-pink' | 'pale-mist' | 'pale-paper'
type NavMode = 'sidebar' | 'dock'
type ModuleKey = 'hero' | 'context' | 'etymology'
type ContextTab = 'examples' | 'phrases'

interface NavItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const NAV_ITEMS: NavItem[] = [
  { id: 'phonetics-learn', label: '音标学习', icon: PhoneticLearnIcon },
  { id: 'phonetics', label: '音标练习', icon: Mic },
  { id: 'dictionary', label: '单词查询', icon: DictionaryIcon },
  { id: 'learn', label: '单词学习', icon: GraduationCap },
  { id: 'dictation', label: '单词默写', icon: PenLine },
  { id: 'errors', label: '生错词本', icon: BookMarked },
  { id: 'roots', label: '词根词缀', icon: Sprout },
  { id: 'books', label: '词库管理', icon: Library },
  { id: 'radio', label: '听力广场', icon: Headphones },
  { id: 'translate', label: '句子翻译', icon: Languages },
  { id: 'reading', label: '文章阅读', icon: BookOpenText },
  { id: 'grammar', label: '基础语法', icon: SpellCheck },
]

const DOCK_IDS = [
  'dictionary',
  'learn',
  'dictation',
  'phonetics',
  'books',
  'errors',
  'radio',
  'reading',
]

const BG_THEMES: { id: BgTheme; label: string; swatch: string }[] = [
  { id: 'slate-dark', label: '沉静暗夜', swatch: '#0D1117' },
  { id: 'oxford-dark', label: '暮色曜蓝', swatch: '#090D1A' },
  { id: 'video-pink', label: '纯裸粉', swatch: '#DFC6BD' },
  { id: 'soft-pink', label: '浅柔粉', swatch: '#EDD9D2' },
  { id: 'pale-mist', label: '纯淡雾青', swatch: '#EAF1EF' },
  { id: 'pale-paper', label: '纯淡米纸', swatch: '#F3EFE6' },
]

const MODULE_META: Record<ModuleKey, string> = {
  hero: '单词跟打',
  context: '例句 / 短语',
  etymology: '构词记忆',
}

/** 交互 02：光跟着鼠标走 + 1px 局部边框点亮 + 极轻微 3D 倾角 */
function LightFollowCard({
  children,
  className = '',
  maxTilt = 2,
}: {
  children: React.ReactNode
  className?: string
  maxTilt?: number
}) {
  const ref = useRef<HTMLDivElement>(null)

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = ref.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      el.style.setProperty('--mx', `${x}px`)
      el.style.setProperty('--my', `${y}px`)
      const rx = (y / rect.height - 0.5) * -maxTilt * 2
      const ry = (x / rect.width - 0.5) * maxTilt * 2
      el.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`
    },
    [maxTilt]
  )

  const handlePointerLeave = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)'
  }, [])

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`lg-light-card ${className}`}
    >
      {children}
    </div>
  )
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function renderHighlightedSentence(sentence: string, word: string) {
  const parts = sentence.split(new RegExp(`(${escapeRegExp(word)})`, 'ig'))
  return parts.map((part, idx) =>
    part.toLowerCase() === word.toLowerCase() ? (
      <span
        key={idx}
        style={{
          color: 'var(--lg-primary)',
          borderBottom: '1px dashed rgba(var(--lg-primary-rgb), 0.55)',
        }}
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  )
}

function renderSearchHighlight(text: string, query: string) {
  const q = query.trim()
  if (!q) return text
  const parts = text.split(new RegExp(`(${escapeRegExp(q)})`, 'ig'))
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark
        key={idx}
        style={{
          background: 'transparent',
          color: 'var(--lg-primary)',
          fontWeight: 600,
        }}
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  )
}

export default function LearnPreviewPage() {
  const [bgTheme, setBgTheme] = useState<BgTheme>('slate-dark')
  const [navMode, setNavMode] = useState<NavMode>('sidebar')
  const [activeNav, setActiveNav] = useState<string>('learn')

  // 学习页状态
  const [wordIndex, setWordIndex] = useState(0)
  const [input, setInput] = useState('')
  const [hasTypo, setHasTypo] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const [rippleIdx, setRippleIdx] = useState(-1)
  const [isSplit, setIsSplit] = useState(false)
  const [speakBeforeSpell, setSpeakBeforeSpell] = useState(false)
  const [accent, setAccent] = useState<'us' | 'uk'>('us')
  const [loopSetting, setLoopSetting] = useState<1 | 2 | 3 | 5>(2)
  const [remainingLoops, setRemainingLoops] = useState(2)
  const [contextTab, setContextTab] = useState<ContextTab>('examples')
  const [expandedModule, setExpandedModule] = useState<ModuleKey | null>(null)
  const [starredIds, setStarredIds] = useState<string[]>(['serendipity'])

  // 交互 04：水滴分裂下拉
  const [openGooey, setOpenGooey] = useState<'accent' | 'loop' | null>(null)

  // 交互 05：命令面板
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdQuery, setCmdQuery] = useState('')
  const [cmdActiveIdx, setCmdActiveIdx] = useState(0)
  const cmdInputRef = useRef<HTMLInputElement>(null)

  // 交互 06：底部 Dock 磁力波浪放大
  const dockRef = useRef<HTMLDivElement>(null)

  // Toast 提示
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const currentWord: MockWord = MOCK_WORDS[wordIndex]
  const isStarred = starredIds.includes(currentWord.id)

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 1900)
  }, [])

  const speakText = useCallback(
    (text: string, targetAccent: 'us' | 'uk' = accent) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = targetAccent === 'uk' ? 'en-GB' : 'en-US'
      utterance.rate = 0.94
      window.speechSynthesis.speak(utterance)
    },
    [accent]
  )

  const switchWord = useCallback(
    (delta: number) => {
      setWordIndex((prev) => (prev + delta + MOCK_WORDS.length) % MOCK_WORDS.length)
      setInput('')
      setHasTypo(false)
      setRippleIdx(-1)
      setRemainingLoops(loopSetting)
    },
    [loopSetting]
  )

  const jumpToWord = useCallback(
    (idx: number) => {
      setWordIndex(idx)
      setInput('')
      setHasTypo(false)
      setRippleIdx(-1)
      setRemainingLoops(loopSetting)
    },
    [loopSetting]
  )

  const toggleStar = useCallback(() => {
    setStarredIds((prev) => {
      const exists = prev.includes(currentWord.id)
      showToast(exists ? `已将「${currentWord.name}」移出生词本` : `已将「${currentWord.name}」加入生词本`)
      return exists ? prev.filter((id) => id !== currentWord.id) : [...prev, currentWord.id]
    })
  }, [currentWord.id, currentWord.name, showToast])

  const selectNav = useCallback(
    (id: string) => {
      setActiveNav(id)
      const item = NAV_ITEMS.find((n) => n.id === id)
      if (item && id !== 'learn') {
        showToast(`已选中「${item.label}」（当前为单词学习页改造样板）`)
      }
    },
    [showToast]
  )

  // 命令面板条目
  const commands = useMemo(() => {
    return [
      ...MOCK_WORDS.map((w, idx) => ({
        group: '本单元单词',
        title: w.name,
        sub: `${w.pos} ${w.meaning}`,
        run: () => jumpToWord(idx),
      })),
      ...NAV_ITEMS.slice(0, 6).map((n) => ({
        group: '快速跳转模块',
        title: n.label,
        sub: '左侧胶囊 / 底部停靠栏联动',
        run: () => selectNav(n.id),
      })),
      ...BG_THEMES.map((t) => ({
        group: '切换视觉主题',
        title: `切换主题：${t.label}`,
        sub: '无光晕液态毛玻璃',
        run: () => {
          setBgTheme(t.id)
          showToast(`主题已切换为「${t.label}」`)
        },
      })),
      {
        group: '布局与快捷操作',
        title: navMode === 'sidebar' ? '切换为底部玻璃停靠栏 (Glass Dock)' : '切回左侧玻璃胶囊菜单',
        sub: '导航形态切换',
        run: () => setNavMode((m) => (m === 'sidebar' ? 'dock' : 'sidebar')),
      },
      {
        group: '布局与快捷操作',
        title: isSplit ? '合并单词显示' : '开启音节切分',
        sub: 'Alt+S',
        run: () => setIsSplit((s) => !s),
      },
    ]
  }, [isSplit, jumpToWord, navMode, selectNav, showToast])

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase()
    if (!q) return commands
    return commands.filter(
      (c) => c.title.toLowerCase().includes(q) || c.sub.toLowerCase().includes(q)
    )
  }, [cmdQuery, commands])

  const safeCmdActiveIdx = Math.min(cmdActiveIdx, Math.max(0, filteredCommands.length - 1))

  // 打开命令面板时自动聚焦输入框
  useEffect(() => {
    if (cmdOpen) {
      const t = setTimeout(() => cmdInputRef.current?.focus(), 30)
      return () => clearTimeout(t)
    }
  }, [cmdOpen])

  // 点击外部关闭水滴菜单
  useEffect(() => {
    const close = () => setOpenGooey(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  // 全局键盘交互（命令面板优先，其次单词跟打）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((open) => {
          if (!open) {
            setCmdQuery('')
            setCmdActiveIdx(0)
          }
          return !open
        })
        return
      }

      if (cmdOpen) {
        if (e.key === 'Escape') {
          e.preventDefault()
          setCmdOpen(false)
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setCmdActiveIdx((prev) => (prev + 1) % Math.max(1, filteredCommands.length))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setCmdActiveIdx(
            (prev) =>
              (prev - 1 + Math.max(1, filteredCommands.length)) %
              Math.max(1, filteredCommands.length)
          )
          return
        }
        if (e.key === 'Enter' && filteredCommands[safeCmdActiveIdx]) {
          e.preventDefault()
          const target = filteredCommands[safeCmdActiveIdx]
          setCmdOpen(false)
          target.run()
          return
        }
        return
      }

      if (e.key === 'Escape' && expandedModule) {
        e.preventDefault()
        setExpandedModule(null)
        return
      }
      if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        setIsSplit((s) => !s)
        return
      }
      if (e.altKey && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        toggleStar()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        speakText(currentWord.name)
        return
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        switchWord(-1)
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        switchWord(1)
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Backspace') {
        e.preventDefault()
        setInput((prev) => {
          const next = prev.slice(0, -1)
          setHasTypo(!currentWord.name.toLowerCase().startsWith(next.toLowerCase()))
          return next
        })
        return
      }

      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault()
        if (input.length >= currentWord.name.length) return
        const expected = currentWord.name[input.length]
        const nextInput = input + e.key
        const typoNow = !currentWord.name.toLowerCase().startsWith(nextInput.toLowerCase())
        setInput(nextInput)
        setHasTypo(typoNow)

        if (e.key.toLowerCase() !== expected.toLowerCase()) {
          setShakeKey((k) => k + 1)
          setRippleIdx(-1)
        } else {
          setRippleIdx(nextInput.length - 1)
          if (nextInput.toLowerCase() === currentWord.name.toLowerCase()) {
            speakText(currentWord.name)
            setTimeout(() => {
              if (remainingLoops > 1) {
                setRemainingLoops((r) => r - 1)
                setInput('')
                setHasTypo(false)
                setRippleIdx(-1)
              } else {
                switchWord(1)
              }
            }, 340)
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    cmdOpen,
    currentWord.name,
    expandedModule,
    filteredCommands,
    input,
    remainingLoops,
    safeCmdActiveIdx,
    speakText,
    switchWord,
    toggleStar,
  ])

  // 底部 Dock 磁力波浪放大事件
  const handleDockMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const dock = dockRef.current
    if (!dock) return
    const items = dock.querySelectorAll<HTMLButtonElement>('[data-dock-btn]')
    items.forEach((item) => {
      const rect = item.getBoundingClientRect()
      const center = rect.left + rect.width / 2
      const dist = Math.abs(e.clientX - center)
      const radius = 115
      if (dist < radius) {
        const factor = Math.cos((dist / radius) * (Math.PI / 2))
        const scale = 1 + factor * 0.42
        const lift = factor * 10
        item.style.transform = `translateY(${-lift}px) scale(${scale})`
      } else {
        item.style.transform = 'translateY(0) scale(1)'
      }
    })
  }, [])

  const handleDockMouseLeave = useCallback(() => {
    const dock = dockRef.current
    if (!dock) return
    dock.querySelectorAll<HTMLButtonElement>('[data-dock-btn]').forEach((item) => {
      item.style.transform = 'translateY(0) scale(1)'
    })
  }, [])

  const doneLoops = loopSetting - remainingLoops
  const unitProgressPct = ((wordIndex + 1) / MOCK_WORDS.length) * 100
  const totalSlots = Math.max(currentWord.name.length, input.length)

  // 渲染拼读高亮或音节切分后的单词标题
  const renderHeadline = () => {
    if (!isSplit) {
      let comboRun = 0
      return currentWord.segments.map((seg, idx) => {
        let color: string | undefined
        if (seg.k === 'v') {
          color = 'var(--lg-primary)'
          comboRun = 0
        } else if (seg.k === 'combo') {
          color = comboRun % 2 === 0 ? 'var(--lg-accent)' : 'var(--lg-accent-soft)'
          comboRun++
        } else {
          comboRun = 0
        }
        return (
          <span key={idx} style={{ color }}>
            {seg.t}
          </span>
        )
      })
    }

    return currentWord.syllables.map((syl, idx) => (
      <React.Fragment key={idx}>
        {idx > 0 && (
          <span style={{ color: 'var(--lg-muted-fg)', opacity: 0.55, padding: '0 0.08em' }}>
            ·
          </span>
        )}
        <span>
          {syl.split(/([aeiou]+)/gi).map((part, pIdx) =>
            /^[aeiou]+$/i.test(part) ? (
              <span key={pIdx} style={{ color: 'var(--lg-primary)' }}>
                {part}
              </span>
            ) : (
              <React.Fragment key={pIdx}>{part}</React.Fragment>
            )
          )}
        </span>
      </React.Fragment>
    ))
  }

  return (
    <div className="lg-preview-root" data-bg={bgTheme}>
      {/* SVG Gooey 液态水滴融合滤镜（交互 04 核心） */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="lg-gooey-filter">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* =================================================================
          双玻璃胶囊主框架：左侧悬浮玻璃胶囊菜单 + 右侧悬浮玻璃胶囊主显示区
         ================================================================= */}
      <div
        className={`relative z-10 min-h-screen w-full p-3.5 sm:p-4 xl:p-5 flex gap-4 xl:gap-5 transition-[filter,padding] duration-300 ${
          cmdOpen ? 'blur-md brightness-95' : ''
        } ${navMode === 'dock' ? 'pb-24' : ''}`}
      >
        {/* ===== 左侧：悬浮玻璃胶囊菜单栏（交互 01：液态高亮块） ===== */}
        <AnimatePresence initial={false}>
          {navMode === 'sidebar' && (
            <motion.aside
              key="sidebar-capsule"
              initial={{ opacity: 0, x: -24, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -24, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
              aria-label="主导航"
              className="lg-glass-capsule hidden lg:flex w-[244px] shrink-0 h-[calc(100vh-2rem)] xl:h-[calc(100vh-2.5rem)] sticky top-4 xl:top-5 rounded-[30px] p-3.5 flex-col overflow-hidden z-20"
            >
              {/* 品牌区 */}
              <div className="flex items-center gap-2.5 px-2 pt-1 pb-3.5 shrink-0">
                <div
                  className="size-9 rounded-[14px] flex items-center justify-center shrink-0"
                  style={{
                    background: 'rgba(var(--lg-primary-rgb), 0.14)',
                    border: '1px solid rgba(var(--lg-primary-rgb), 0.28)',
                    boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                  }}
                >
                  <img src="/logo111.png" alt="LinguaLoop" className="size-6 object-contain" />
                </div>
                <div className="min-w-0 flex flex-col gap-0.5">
                  <h1
                    className="text-[21px] font-medium leading-none tracking-tight"
                    style={{ fontFamily: 'var(--lg-font-serif)', color: 'var(--lg-fg)' }}
                  >
                    LinguaLoop
                  </h1>
                  <span
                    className="text-[10.5px] leading-none tracking-[0.28em]"
                    style={{ color: 'var(--lg-muted-fg)' }}
                  >
                    林瓜鲁普
                  </span>
                </div>
              </div>

              {/* 侧栏快速命令入口 */}
              <button
                type="button"
                onClick={() => {
                  setCmdQuery('')
                  setCmdActiveIdx(0)
                  setCmdOpen(true)
                }}
                className="mx-1 mb-3 h-9 px-3 rounded-full flex items-center justify-between text-[12.5px] cursor-pointer transition-all shrink-0"
                style={{
                  background: 'var(--lg-pill-bg)',
                  border: '1px solid var(--lg-capsule-border)',
                  color: 'var(--lg-muted-fg)',
                  boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <Search className="size-3.5" />
                  <span>快速跳转 / 查词</span>
                </span>
                <kbd className="lg-kbd">Ctrl+K</kbd>
              </button>

              {/* 导航列表 + Framer Motion 液态滑动高亮胶囊 */}
              <nav className="relative flex-1 min-h-0 overflow-y-auto lg-no-scrollbar px-0.5 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  const isActive = activeNav === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectNav(item.id)}
                      className="relative w-full h-9 px-3 rounded-full flex items-center gap-2.5 text-[13.5px] cursor-pointer transition-colors text-left"
                      style={{
                        color: isActive ? 'var(--lg-fg)' : 'var(--lg-muted-fg)',
                        fontWeight: isActive ? 500 : 400,
                      }}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="lg-sidebar-liquid-pill"
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 28,
                            mass: 0.85,
                          }}
                          className="absolute inset-0 rounded-full"
                          style={{
                            background: 'var(--lg-nav-pill-bg)',
                            border: '1px solid var(--lg-capsule-border)',
                            boxShadow: 'var(--lg-nav-pill-shadow)',
                          }}
                        />
                      )}
                      <span
                        className="relative z-10 flex items-center justify-center"
                        style={{ color: isActive ? 'var(--lg-primary)' : 'inherit' }}
                      >
                        <Icon className="size-4 shrink-0" />
                      </span>
                      <span className="relative z-10 truncate">{item.label}</span>
                    </button>
                  )
                })}
              </nav>

              {/* 胶囊底部操作区 */}
              <div
                className="shrink-0 pt-2.5 mt-2 flex flex-col gap-1"
                style={{ borderTop: '1px solid var(--lg-divider)' }}
              >
                <button
                  type="button"
                  onClick={() => setNavMode('dock')}
                  className="w-full h-9 px-3 rounded-full flex items-center gap-2.5 text-[13px] cursor-pointer transition-colors hover:opacity-100 opacity-80"
                  style={{ color: 'var(--lg-fg-soft)' }}
                  title="切换为底部玻璃停靠栏"
                >
                  <PanelBottom className="size-4 shrink-0" />
                  <span>切到底部停靠栏</span>
                </button>
                <button
                  type="button"
                  onClick={() => showToast('偏好设置（双玻璃胶囊样板示意）')}
                  className="w-full h-9 px-3 rounded-full flex items-center gap-2.5 text-[13px] cursor-pointer transition-colors hover:opacity-100 opacity-80"
                  style={{ color: 'var(--lg-fg-soft)' }}
                >
                  <Settings className="size-4 shrink-0" />
                  <span>偏好设置</span>
                </button>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* ===== 右侧：主显示区玻璃胶囊 ===== */}
        <motion.main
          layout
          transition={{ type: 'spring', stiffness: 280, damping: 30 }}
          className="lg-glass-capsule flex-1 min-w-0 min-h-[calc(100vh-2rem)] xl:min-h-[calc(100vh-2.5rem)] rounded-[32px] flex flex-col overflow-hidden relative z-10"
        >
          {/* 1. 主胶囊顶部一体式玻璃工具栏 */}
          <header
            className="relative px-5 sm:px-7 py-3.5 flex items-center justify-between gap-3 flex-wrap shrink-0"
            style={{ borderBottom: '1px solid var(--lg-divider)' }}
          >
            {/* 左侧：词书面包屑 + 样板标识 */}
            <div className="flex items-center gap-2.5 min-w-0">
              {navMode === 'dock' && (
                <button
                  type="button"
                  onClick={() => setNavMode('sidebar')}
                  className="size-8 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                  style={{
                    background: 'var(--lg-pill-bg)',
                    border: '1px solid var(--lg-capsule-border)',
                    color: 'var(--lg-fg-soft)',
                  }}
                  title="恢复左侧玻璃胶囊菜单"
                >
                  <PanelLeft className="size-4" />
                </button>
              )}
              <div className="flex items-center gap-2 text-[14px] min-w-0">
                <strong className="font-semibold shrink-0" style={{ color: 'var(--lg-fg)' }}>
                  CET-4 核心词
                </strong>
                <span className="opacity-40">/</span>
                <span className="truncate" style={{ color: 'var(--lg-muted-fg)' }}>
                  Unit 3 · 光影与心境
                </span>
                <span
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'rgba(var(--lg-primary-rgb), 0.14)',
                    color: 'var(--lg-primary)',
                    border: '1px solid rgba(var(--lg-primary-rgb), 0.28)',
                  }}
                >
                  <Sparkles className="size-3" />
                  双胶囊样板
                </span>
              </div>
            </div>

            {/* 右侧：主题色点 + 水滴分裂筛选 + 重来 */}
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              {/* 主题快速切换胶囊 */}
              <div
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full"
                style={{
                  background: 'var(--lg-pill-bg)',
                  border: '1px solid var(--lg-capsule-border)',
                  boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                }}
              >
                {BG_THEMES.map((t) => {
                  const active = bgTheme === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBgTheme(t.id)}
                      title={`切换背景：${t.label}`}
                      className="h-6 px-2 rounded-full inline-flex items-center gap-1.5 text-[11.5px] cursor-pointer transition-all"
                      style={{
                        background: active ? 'var(--lg-nav-pill-bg)' : 'transparent',
                        color: active ? 'var(--lg-fg)' : 'var(--lg-muted-fg)',
                        fontWeight: active ? 500 : 400,
                      }}
                    >
                      <span
                        className="size-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: t.swatch,
                          border: '1px solid rgba(128,128,128,0.35)',
                        }}
                      />
                      <span className="hidden xl:inline">{t.label}</span>
                    </button>
                  )
                })}
              </div>

              {/* 交互 04：水滴分裂筛选 1 —— 美音 / 英音 */}
              <div
                className={`lg-gooey-wrap ${openGooey === 'accent' ? 'open' : ''}`}
                onClick={(e) => e.stopPropagation()}
                title="交互 04：点击体验水滴分裂筛选"
              >
                <button
                  type="button"
                  className="lg-gooey-trigger"
                  onClick={() => setOpenGooey((prev) => (prev === 'accent' ? null : 'accent'))}
                >
                  {accent === 'us' ? '美音 US ▾' : '英音 UK ▾'}
                </button>
                <div className="lg-gooey-options">
                  {(['us', 'uk'] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`lg-gooey-opt ${accent === val ? 'selected' : ''}`}
                      onClick={() => {
                        setAccent(val)
                        setOpenGooey(null)
                        showToast(`发音已切换为 ${val === 'us' ? '美音 (US)' : '英音 (UK)'}`)
                      }}
                    >
                      {val === 'us' ? '美音 US' : '英音 UK'}
                    </button>
                  ))}
                </div>
              </div>

              {/* 交互 04：水滴分裂筛选 2 —— 循环次数 */}
              <div
                className={`lg-gooey-wrap ${openGooey === 'loop' ? 'open' : ''}`}
                onClick={(e) => e.stopPropagation()}
                title="交互 04：点击体验水滴分裂筛选"
              >
                <button
                  type="button"
                  className="lg-gooey-trigger"
                  onClick={() => setOpenGooey((prev) => (prev === 'loop' ? null : 'loop'))}
                >
                  循环 {loopSetting}次 ▾
                </button>
                <div className="lg-gooey-options">
                  {([1, 2, 3, 5] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={`lg-gooey-opt ${loopSetting === cnt ? 'selected' : ''}`}
                      onClick={() => {
                        setLoopSetting(cnt)
                        setRemainingLoops(cnt)
                        setOpenGooey(null)
                      }}
                    >
                      {cnt}次
                    </button>
                  ))}
                </div>
              </div>

              {/* 重来按钮 */}
              <button
                type="button"
                onClick={() => {
                  jumpToWord(0)
                  showToast('已回到本单元第 1 个单词')
                }}
                className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[12.5px] cursor-pointer transition-all hover:-translate-y-0.5"
                style={{
                  background: 'var(--lg-pill-bg)',
                  border: '1px solid var(--lg-capsule-border)',
                  color: 'var(--lg-fg-soft)',
                  boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                }}
                title="回到本单元第一词"
              >
                <RotateCcw className="size-3.5" />
                <span>重来</span>
              </button>
            </div>

            {/* 顶部进度轨道 */}
            <div
              className="absolute left-6 right-6 bottom-0 h-[2.5px] rounded-full overflow-hidden"
              style={{ background: 'var(--lg-divider)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-500 ease-out"
                style={{ width: `${unitProgressPct}%`, background: 'var(--lg-primary)' }}
              />
            </div>
          </header>

          {/* 2. 主胶囊中央学习舞台（嵌套双层玻璃模块 + 左右切词浮钮） */}
          <section className="flex-1 min-h-0 flex items-center justify-center px-4 sm:px-6 xl:px-8 py-5 relative">
            <div className="w-full max-w-[980px] flex items-center gap-3.5 sm:gap-5">
              {/* 上一词玻璃圆钮 */}
              <button
                type="button"
                onClick={() => switchWord(-1)}
                title="上一词 (←)"
                aria-label="上一词"
                className="hidden md:grid size-11 rounded-full place-items-center shrink-0 cursor-pointer transition-all hover:scale-108 active:scale-95"
                style={{
                  background: 'var(--lg-pill-bg)',
                  border: '1px solid var(--lg-capsule-border)',
                  color: 'var(--lg-muted-fg)',
                  boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                }}
              >
                <ChevronLeft className="size-5" />
              </button>

              {/* 三模块网格 / 就地放大舞台 */}
              <div className="flex-1 min-w-0 flex flex-col gap-3.5">
                <div
                  className={
                    expandedModule
                      ? 'flex flex-col gap-3.5'
                      : 'grid grid-cols-1 md:grid-cols-[1.58fr_1fr] gap-3.5'
                  }
                >
                  {/* 模块 A：单词跟打主卡 */}
                  {(!expandedModule || expandedModule === 'hero') && (
                    <LightFollowCard
                      maxTilt={0.6}
                      className={`lg-sub-card rounded-[24px] px-5 sm:px-7 py-5 text-center flex flex-col justify-between ${
                        expandedModule === 'hero' ? 'min-h-[460px]' : 'md:col-span-2'
                      }`}
                    >
                      {/* 卡片顶栏：循环圆点 + 模式/音节/生词本/放大 */}
                      <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                        <div className="flex items-center gap-2">
                          <div
                            className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[12.5px]"
                            style={{
                              background: 'var(--lg-pill-bg)',
                              border: '1px solid var(--lg-capsule-border)',
                              color: 'var(--lg-muted-fg)',
                            }}
                          >
                            <span className="inline-flex gap-1.5">
                              {Array.from({ length: loopSetting }).map((_, i) => (
                                <span
                                  key={i}
                                  className="size-2 rounded-full transition-colors"
                                  style={{
                                    background:
                                      i < doneLoops ? 'var(--lg-primary)' : 'var(--lg-divider)',
                                  }}
                                />
                              ))}
                            </span>
                            <span>还需再打 {remainingLoops} 遍</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setSpeakBeforeSpell((v) => !v)
                              showToast(
                                !speakBeforeSpell
                                  ? '已开启「先读后拼」模式（样板演示）'
                                  : '已切换为「仅拼写」模式'
                              )
                            }}
                            className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] cursor-pointer transition-all"
                            style={{
                              background: speakBeforeSpell
                                ? 'rgba(var(--lg-primary-rgb), 0.16)'
                                : 'var(--lg-pill-bg)',
                              border: speakBeforeSpell
                                ? '1px solid rgba(var(--lg-primary-rgb), 0.36)'
                                : '1px solid var(--lg-capsule-border)',
                              color: speakBeforeSpell ? 'var(--lg-primary)' : 'var(--lg-fg-soft)',
                            }}
                          >
                            {speakBeforeSpell ? (
                              <Mic className="size-3.5" />
                            ) : (
                              <MicOff className="size-3.5" />
                            )}
                            <span>{speakBeforeSpell ? '先读后拼' : '仅拼写'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsSplit((s) => !s)}
                            className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] cursor-pointer transition-all"
                            style={{
                              background: isSplit
                                ? 'rgba(var(--lg-primary-rgb), 0.16)'
                                : 'var(--lg-pill-bg)',
                              border: isSplit
                                ? '1px solid rgba(var(--lg-primary-rgb), 0.36)'
                                : '1px solid var(--lg-capsule-border)',
                              color: isSplit ? 'var(--lg-primary)' : 'var(--lg-fg-soft)',
                            }}
                            title="音节切分 (Alt+S)"
                          >
                            {isSplit ? (
                              <Combine className="size-3.5" />
                            ) : (
                              <Scissors className="size-3.5" />
                            )}
                            <span>{isSplit ? '合并' : '音节'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={toggleStar}
                            className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] cursor-pointer transition-all"
                            style={{
                              background: isStarred
                                ? 'rgba(246, 211, 101, 0.18)'
                                : 'var(--lg-pill-bg)',
                              border: isStarred
                                ? '1px solid rgba(246, 211, 101, 0.44)'
                                : '1px solid var(--lg-capsule-border)',
                              color: isStarred ? 'var(--lg-accent)' : 'var(--lg-fg-soft)',
                            }}
                            title="加入生词本 (Alt+W)"
                          >
                            <Star
                              className={`size-3.5 ${isStarred ? 'fill-current' : ''}`}
                            />
                            <span>{isStarred ? '已在生词本' : '生词本'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedModule((m) => (m === 'hero' ? null : 'hero'))
                            }
                            className="size-8 rounded-full grid place-items-center cursor-pointer transition-transform hover:scale-105"
                            style={{
                              background: 'var(--lg-pill-bg)',
                              border: '1px solid var(--lg-capsule-border)',
                              color: 'var(--lg-muted-fg)',
                            }}
                            title={expandedModule === 'hero' ? '恢复三栏视图' : '交互 03：就地放大'}
                          >
                            {expandedModule === 'hero' ? (
                              <Minimize2 className="size-3.5" />
                            ) : (
                              <Maximize2 className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* 单词主标题 + 音标 + 释义 */}
                      <div className="my-auto py-1">
                        <h2
                          className="min-h-[72px] flex items-center justify-center leading-tight tracking-tight"
                          style={{
                            fontFamily: 'var(--lg-font-serif)',
                            fontSize: 'clamp(2.8rem, 5vw, 4.2rem)',
                            color: 'var(--lg-fg)',
                          }}
                        >
                          {renderHeadline()}
                        </h2>

                        <div className="flex items-center justify-center gap-2.5 mt-1.5 flex-wrap">
                          {(
                            [
                              { k: 'us', label: '美', ipa: currentWord.us },
                              { k: 'uk', label: '英', ipa: currentWord.uk },
                            ] as const
                          ).map((p) => (
                            <button
                              key={p.k}
                              type="button"
                              onClick={() => speakText(currentWord.name, p.k)}
                              className="h-8 px-3 rounded-full inline-flex items-center gap-2 cursor-pointer transition-all hover:-translate-y-0.5"
                              style={{
                                background: 'var(--lg-pill-bg)',
                                border:
                                  accent === p.k
                                    ? '1px solid rgba(var(--lg-primary-rgb), 0.36)'
                                    : '1px solid var(--lg-capsule-border)',
                                color: 'var(--lg-fg-soft)',
                                boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                              }}
                            >
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--lg-muted-fg)' }}
                              >
                                {p.label}
                              </span>
                              <span
                                className="text-[16.5px]"
                                style={{ fontFamily: 'var(--lg-font-serif)' }}
                              >
                                {p.ipa}
                              </span>
                              <Volume2 className="size-3.5 opacity-60" />
                            </button>
                          ))}
                        </div>

                        <p
                          className="mt-2.5 text-[15.5px] leading-relaxed"
                          style={{ color: 'var(--lg-fg-soft)' }}
                        >
                          <span
                            className="italic mr-2"
                            style={{
                              fontFamily: 'var(--lg-font-serif)',
                              color: 'var(--lg-muted-fg)',
                            }}
                          >
                            {currentWord.pos}
                          </span>
                          {currentWord.meaning}
                        </p>

                        {/* 四线三格实时跟打区 */}
                        <div
                          key={shakeKey}
                          className={`lg-typing-stage mx-auto mt-3 ${hasTypo ? 'typo' : ''} ${
                            shakeKey > 0 && hasTypo ? 'shake' : ''
                          }`}
                        >
                          <div className="lg-four-lines">
                            <div />
                            <div />
                            <div />
                            <div />
                          </div>
                          <div
                            className="relative z-10 inline-flex items-center h-full"
                            style={{
                              fontFamily: 'var(--lg-font-mono)',
                              fontSize: 'clamp(1.85rem, 3vw, 2.5rem)',
                            }}
                          >
                            {Array.from({ length: totalSlots }).map((_, i) => {
                              const isTyped = i < input.length
                              const isCurrent = i === input.length
                              const ch = input[i] || ''
                              const ok =
                                isTyped &&
                                currentWord.name[i] &&
                                ch.toLowerCase() === currentWord.name[i].toLowerCase()
                              return (
                                <div
                                  key={i}
                                  className="relative w-[1.06ch] h-full flex items-center justify-center"
                                >
                                  {isCurrent && (
                                    <span
                                      className="lg-caret-blink absolute left-0 top-3 bottom-4 w-[2px] rounded-full"
                                      style={{
                                        background: hasTypo
                                          ? 'var(--lg-danger)'
                                          : 'var(--lg-primary)',
                                      }}
                                    />
                                  )}
                                  {isTyped && (
                                    <span
                                      className="lg-char-pop -translate-y-1"
                                      style={{
                                        color: ok ? 'var(--lg-fg)' : 'var(--lg-danger)',
                                        fontWeight: ok ? 400 : 600,
                                      }}
                                    >
                                      {ch}
                                    </span>
                                  )}
                                  {i === rippleIdx && <span className="lg-key-ripple" />}
                                  {!isTyped && (
                                    <span
                                      className="absolute bottom-1.5 left-[22%] right-[22%] h-[2px] rounded-full"
                                      style={{ background: 'var(--lg-line-strong)' }}
                                    />
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>

                        <p
                          className="text-[11.5px] mt-1"
                          style={{ color: 'var(--lg-muted-fg)' }}
                        >
                          直接敲击键盘实时跟打 · 悬停卡片体验光随鼠标 · 点右上角箭头就地放大
                        </p>
                      </div>
                    </LightFollowCard>
                  )}

                  {/* 模块 B：例句 / 短语精读卡 */}
                  {(!expandedModule || expandedModule === 'context') && (
                    <LightFollowCard
                      maxTilt={2.2}
                      className={`lg-sub-card rounded-[24px] p-5 flex flex-col ${
                        expandedModule === 'context' ? 'min-h-[440px]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-3.5">
                        {/* 液态滑动分段 Tab */}
                        <div
                          className="relative inline-flex p-1 rounded-full"
                          style={{
                            background: 'var(--lg-pill-bg)',
                            border: '1px solid var(--lg-divider)',
                          }}
                        >
                          {(
                            [
                              { id: 'examples', label: '例句' },
                              { id: 'phrases', label: '短语' },
                            ] as const
                          ).map((tab) => {
                            const active = contextTab === tab.id
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setContextTab(tab.id)}
                                className="relative z-10 h-7 px-3.5 rounded-full text-[12.5px] font-medium cursor-pointer transition-colors"
                                style={{
                                  color: active ? 'var(--lg-fg)' : 'var(--lg-muted-fg)',
                                }}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="lg-context-tab-pill"
                                    transition={{
                                      type: 'spring',
                                      stiffness: 420,
                                      damping: 30,
                                    }}
                                    className="absolute inset-0 rounded-full -z-10"
                                    style={{
                                      background: 'var(--lg-nav-pill-bg)',
                                      border: '1px solid var(--lg-capsule-border)',
                                      boxShadow: 'var(--lg-nav-pill-shadow)',
                                    }}
                                  />
                                )}
                                {tab.label}
                              </button>
                            )
                          })}
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className="text-[12px]"
                            style={{ color: 'var(--lg-muted-fg)' }}
                          >
                            {contextTab === 'examples'
                              ? `${currentWord.examples.length} 条`
                              : `${currentWord.phrases.length} 条`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedModule((m) => (m === 'context' ? null : 'context'))
                            }
                            className="size-7 rounded-full grid place-items-center cursor-pointer transition-transform hover:scale-105"
                            style={{
                              background: 'var(--lg-pill-bg)',
                              border: '1px solid var(--lg-capsule-border)',
                              color: 'var(--lg-muted-fg)',
                            }}
                            title={expandedModule === 'context' ? '恢复三栏视图' : '就地放大例句/短语'}
                          >
                            {expandedModule === 'context' ? (
                              <Minimize2 className="size-3.5" />
                            ) : (
                              <Maximize2 className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {contextTab === 'examples' ? (
                        <div className="flex flex-col gap-3 text-left">
                          {currentWord.examples.map((ex, idx) => (
                            <div
                              key={idx}
                              className="grid grid-cols-[18px_1fr_28px] gap-2 items-start pt-2.5 first:pt-0"
                              style={{
                                borderTop: idx > 0 ? '1px dashed var(--lg-divider)' : 'none',
                              }}
                            >
                              <span
                                className="text-[14px]"
                                style={{
                                  fontFamily: 'var(--lg-font-serif)',
                                  color: 'var(--lg-muted-fg)',
                                }}
                              >
                                {idx + 1}
                              </span>
                              <div>
                                <div
                                  className="text-[15.5px] leading-snug"
                                  style={{
                                    fontFamily: 'var(--lg-font-serif)',
                                    color: 'var(--lg-fg)',
                                  }}
                                >
                                  {renderHighlightedSentence(ex.en, currentWord.name)}
                                </div>
                                <div
                                  className="text-[12.5px] mt-1 leading-relaxed"
                                  style={{ color: 'var(--lg-muted-fg)' }}
                                >
                                  {ex.cn}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => speakText(ex.en)}
                                className="size-7 rounded-full grid place-items-center cursor-pointer transition-colors hover:opacity-100 opacity-70"
                                style={{ color: 'var(--lg-muted-fg)' }}
                                title="朗读例句"
                              >
                                <Volume2 className="size-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                          {currentWord.phrases.map((ph, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => speakText(ph.en)}
                              className="p-2.5 rounded-[14px] text-left cursor-pointer transition-all hover:-translate-y-0.5"
                              style={{
                                background: 'var(--lg-pill-bg)',
                                border: '1px solid var(--lg-divider)',
                              }}
                            >
                              <div
                                className="text-[15px]"
                                style={{
                                  fontFamily: 'var(--lg-font-serif)',
                                  color: 'var(--lg-fg)',
                                }}
                              >
                                {ph.en}
                              </div>
                              <div
                                className="text-[12px] mt-0.5"
                                style={{ color: 'var(--lg-muted-fg)' }}
                              >
                                {ph.cn}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </LightFollowCard>
                  )}

                  {/* 模块 C：构词记忆（深炭黑视觉锚点卡） */}
                  {(!expandedModule || expandedModule === 'etymology') && (
                    <LightFollowCard
                      maxTilt={2.4}
                      className={`lg-anchor-card rounded-[24px] p-5 flex flex-col ${
                        expandedModule === 'etymology' ? 'min-h-[440px]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-3.5">
                        <span className="text-[13.5px] font-medium text-white">构词记忆</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-white/60">词根拆解</span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedModule((m) => (m === 'etymology' ? null : 'etymology'))
                            }
                            className="size-7 rounded-full grid place-items-center cursor-pointer transition-transform hover:scale-105 bg-white/10 border border-white/15 text-white/75 hover:text-white"
                            title={expandedModule === 'etymology' ? '恢复三栏视图' : '就地放大构词记忆'}
                          >
                            {expandedModule === 'etymology' ? (
                              <Minimize2 className="size-3.5" />
                            ) : (
                              <Maximize2 className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mb-3.5 text-left">
                        {currentWord.morphemes.map((m, idx) => (
                          <React.Fragment key={idx}>
                            {idx > 0 && (
                              <span
                                className="text-[16px] text-white/45"
                                style={{ fontFamily: 'var(--lg-font-serif)' }}
                              >
                                +
                              </span>
                            )}
                            <div
                              className="px-3 py-1.5 rounded-[14px] flex flex-col gap-0.5"
                              style={{
                                background:
                                  m.role === 'root'
                                    ? 'rgba(var(--lg-primary-rgb), 0.22)'
                                    : 'rgba(255, 255, 255, 0.08)',
                                border:
                                  m.role === 'root'
                                    ? '1px solid rgba(var(--lg-primary-rgb), 0.48)'
                                    : '1px solid rgba(255, 255, 255, 0.14)',
                              }}
                            >
                              <span
                                className="text-[19px] leading-tight"
                                style={{
                                  fontFamily: 'var(--lg-font-serif)',
                                  color: m.role === 'root' ? 'var(--lg-primary)' : '#FFFFFF',
                                }}
                              >
                                {m.text}
                              </span>
                              <span className="text-[11px] text-white/60">{m.meaning}</span>
                            </div>
                          </React.Fragment>
                        ))}
                      </div>

                      <p className="text-[13.5px] leading-relaxed text-white/80 text-left">
                        {currentWord.derivation}
                      </p>
                    </LightFollowCard>
                  )}
                </div>

                {/* 交互 03：模块就地放大时的底部玻璃缩略图切换条 */}
                {expandedModule && (
                  <div className="flex items-center justify-center gap-2.5 pt-1 flex-wrap">
                    {(Object.keys(MODULE_META) as ModuleKey[])
                      .filter((k) => k !== expandedModule)
                      .map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setExpandedModule(k)}
                          className="h-9 px-3.5 rounded-[14px] text-[12.5px] cursor-pointer transition-all hover:-translate-y-0.5"
                          style={{
                            background: 'var(--lg-pill-bg)',
                            border: '1px solid var(--lg-capsule-border)',
                            color: 'var(--lg-fg-soft)',
                            boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                          }}
                        >
                          切到 · {MODULE_META[k]}
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => setExpandedModule(null)}
                      className="h-9 px-3.5 rounded-[14px] text-[12.5px] font-medium cursor-pointer transition-all hover:-translate-y-0.5"
                      style={{
                        background: 'rgba(var(--lg-primary-rgb), 0.14)',
                        border: '1px solid rgba(var(--lg-primary-rgb), 0.36)',
                        color: 'var(--lg-primary)',
                      }}
                    >
                      恢复三栏视图 (Esc)
                    </button>
                  </div>
                )}
              </div>

              {/* 下一词玻璃圆钮 */}
              <button
                type="button"
                onClick={() => switchWord(1)}
                title="下一词 (→)"
                aria-label="下一词"
                className="hidden md:grid size-11 rounded-full place-items-center shrink-0 cursor-pointer transition-all hover:scale-108 active:scale-95"
                style={{
                  background: 'var(--lg-pill-bg)',
                  border: '1px solid var(--lg-capsule-border)',
                  color: 'var(--lg-muted-fg)',
                  boxShadow: 'inset 0 1px 0 var(--lg-capsule-highlight)',
                }}
              >
                <ChevronRight className="size-5" />
              </button>
            </div>
          </section>

          {/* 3. 主胶囊底部一体式快捷键栏 */}
          <footer
            className="px-5 sm:px-7 py-3 flex items-center justify-between gap-3 flex-wrap text-[12.5px] shrink-0"
            style={{
              borderTop: '1px solid var(--lg-divider)',
              color: 'var(--lg-muted-fg)',
            }}
          >
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <strong className="font-semibold" style={{ color: 'var(--lg-fg)' }}>
                {wordIndex + 1} / {MOCK_WORDS.length}
              </strong>
              <span>单词</span>
            </div>

            <div className="flex items-center gap-3.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setCmdQuery('')
                  setCmdActiveIdx(0)
                  setCmdOpen(true)
                }}
                className="inline-flex items-center gap-1.5 cursor-pointer hover:opacity-100 opacity-85"
              >
                <kbd className="lg-kbd">Ctrl+K</kbd>
                <span>命令面板</span>
              </button>
              <button
                type="button"
                onClick={toggleStar}
                className="inline-flex items-center gap-1.5 cursor-pointer hover:opacity-100 opacity-85"
              >
                <kbd className="lg-kbd">Alt+W</kbd>
                <span>生词本</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSplit((s) => !s)}
                className="inline-flex items-center gap-1.5 cursor-pointer hover:opacity-100 opacity-85"
              >
                <kbd className="lg-kbd">Alt+S</kbd>
                <span>音节</span>
              </button>
              <button
                type="button"
                onClick={() => speakText(currentWord.name)}
                className="inline-flex items-center gap-1.5 cursor-pointer hover:opacity-100 opacity-85"
              >
                <kbd className="lg-kbd">Ctrl+J</kbd>
                <span>发音</span>
              </button>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => switchWord(-1)}
                  className="cursor-pointer"
                  aria-label="上一词"
                >
                  <kbd className="lg-kbd">←</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => switchWord(1)}
                  className="cursor-pointer"
                  aria-label="下一词"
                >
                  <kbd className="lg-kbd">→</kbd>
                </button>
                <span className="ml-0.5">切词</span>
              </div>
            </div>
          </footer>
        </motion.main>
      </div>

      {/* ===== 交互 06：底部悬浮玻璃停靠栏 (GLASS DOCK) ===== */}
      <AnimatePresence>
        {navMode === 'dock' && (
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="fixed left-1/2 bottom-4 -translate-x-1/2 z-40"
          >
            <div
              ref={dockRef}
              onMouseMove={handleDockMouseMove}
              onMouseLeave={handleDockMouseLeave}
              className="lg-glass-capsule flex items-end gap-1.5 px-3.5 py-2 h-[60px] rounded-full"
            >
              {DOCK_IDS.map((id) => {
                const item = NAV_ITEMS.find((n) => n.id === id)
                if (!item) return null
                const Icon = item.icon
                const active = activeNav === id
                return (
                  <button
                    key={id}
                    type="button"
                    data-dock-btn
                    onClick={() => selectNav(id)}
                    className="group relative size-[42px] rounded-[14px] grid place-items-center cursor-pointer origin-bottom transition-[transform,background-color,color] duration-150"
                    style={{
                      background: active
                        ? 'rgba(var(--lg-primary-rgb), 0.18)'
                        : 'var(--lg-pill-bg)',
                      border: active
                        ? '1px solid rgba(var(--lg-primary-rgb), 0.40)'
                        : '1px solid transparent',
                      color: active ? 'var(--lg-primary)' : 'var(--lg-fg-soft)',
                    }}
                  >
                    <Icon className="size-[18px]" />
                    <span
                      className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full text-[11.5px] whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{
                        background: 'var(--lg-modal-bg)',
                        border: '1px solid var(--lg-capsule-border)',
                        color: 'var(--lg-fg)',
                      }}
                    >
                      {item.label}
                    </span>
                  </button>
                )
              })}

              <div
                className="w-px h-6 mx-1 mb-2"
                style={{ background: 'var(--lg-divider)' }}
              />

              <button
                type="button"
                data-dock-btn
                onClick={() => setNavMode('sidebar')}
                className="group relative size-[42px] rounded-[14px] grid place-items-center cursor-pointer origin-bottom transition-transform duration-150"
                style={{
                  background: 'var(--lg-pill-bg)',
                  color: 'var(--lg-fg-soft)',
                }}
              >
                <PanelLeft className="size-[18px]" />
                <span
                  className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full text-[11.5px] whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{
                    background: 'var(--lg-modal-bg)',
                    border: '1px solid var(--lg-capsule-border)',
                    color: 'var(--lg-fg)',
                  }}
                >
                  切回左侧胶囊菜单
                </span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===== 交互 05：居中毛玻璃命令面板 (Ctrl+K / ⌘K) ===== */}
      <AnimatePresence>
        {cmdOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCmdOpen(false)}
            className="fixed inset-0 z-50 bg-black/25 flex items-start justify-center pt-[13vh] px-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label="命令面板"
              className="w-full max-w-[560px] rounded-[26px] overflow-hidden"
              style={{
                background: 'var(--lg-modal-bg)',
                border: '1px solid var(--lg-capsule-border)',
                backdropFilter: 'blur(32px) saturate(150%)',
                WebkitBackdropFilter: 'blur(32px) saturate(150%)',
                boxShadow:
                  'inset 0 1.5px 0 var(--lg-capsule-highlight), 0 30px 70px -16px rgba(0,0,0,0.45)',
              }}
            >
              <div
                className="flex items-center gap-2.5 px-4 py-3.5"
                style={{ borderBottom: '1px solid var(--lg-divider)' }}
              >
                <Search className="size-4 shrink-0" style={{ color: 'var(--lg-primary)' }} />
                <input
                  ref={cmdInputRef}
                  value={cmdQuery}
                  onChange={(e) => {
                    setCmdQuery(e.target.value)
                    setCmdActiveIdx(0)
                  }}
                  placeholder="搜索本单元单词、切换页面、切换主题或停靠栏..."
                  className="flex-1 bg-transparent border-none outline-none text-[14.5px]"
                  style={{ color: 'var(--lg-fg)' }}
                />
                <kbd className="lg-kbd">Esc</kbd>
              </div>

              <div className="max-h-[340px] overflow-y-auto p-2">
                {filteredCommands.length === 0 ? (
                  <div
                    className="py-7 text-center text-[13px]"
                    style={{ color: 'var(--lg-muted-fg)' }}
                  >
                    未找到匹配命令或单词
                  </div>
                ) : (
                  filteredCommands.map((cmd, idx) => {
                    const showGroup =
                      idx === 0 || filteredCommands[idx - 1].group !== cmd.group
                    const selected = idx === safeCmdActiveIdx
                    return (
                      <React.Fragment key={`${cmd.group}-${cmd.title}`}>
                        {showGroup && (
                          <div
                            className="text-[11px] px-2.5 pt-2 pb-1 tracking-wide"
                            style={{ color: 'var(--lg-muted-fg)' }}
                          >
                            {cmd.group}
                          </div>
                        )}
                        <button
                          type="button"
                          onMouseEnter={() => setCmdActiveIdx(idx)}
                          onClick={() => {
                            setCmdOpen(false)
                            cmd.run()
                          }}
                          className="w-full px-3 py-2 rounded-[14px] flex items-center justify-between text-[13.5px] cursor-pointer transition-colors text-left"
                          style={{
                            background: selected
                              ? 'rgba(var(--lg-primary-rgb), 0.14)'
                              : 'transparent',
                            border: selected
                              ? '1px solid rgba(var(--lg-primary-rgb), 0.30)'
                              : '1px solid transparent',
                            color: selected ? 'var(--lg-fg)' : 'var(--lg-fg-soft)',
                          }}
                        >
                          <span>{renderSearchHighlight(cmd.title, cmdQuery)}</span>
                          <span
                            className="text-[12px] ml-3 truncate"
                            style={{ color: 'var(--lg-muted-fg)' }}
                          >
                            {cmd.sub}
                          </span>
                        </button>
                      </React.Fragment>
                    )
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast 提示胶囊 */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-5 right-6 z-50 px-4 py-2 rounded-full text-[12.5px] pointer-events-none"
            style={{
              background: 'var(--lg-modal-bg)',
              border: '1px solid var(--lg-capsule-border)',
              backdropFilter: 'blur(20px)',
              color: 'var(--lg-fg)',
              boxShadow: '0 12px 30px -10px rgba(0, 0, 0, 0.32)',
            }}
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

