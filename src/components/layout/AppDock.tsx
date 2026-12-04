'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  BookMarked,
  BookOpenText,
  GraduationCap,
  Headphones,
  Languages,
  LayoutGrid,
  Library,
  Mic,
  PanelLeft,
  PenLine,
  RotateCcw,
  Settings,
  SpellCheck,
  Sprout,
} from 'lucide-react'
import { DictionaryIcon, PhoneticLearnIcon } from './NavIcons'
import {
  DEFAULT_DOCK_FOLDER_IDS,
  DEFAULT_DOCK_PINNED_IDS,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore'
import { isChromelessRoute } from '@/lib/chromelessRoutes'

interface DockModuleItem {
  id: string
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
}

const ALL_MODULES: DockModuleItem[] = [
  { id: 'learn', label: '单词学习', href: '/learn', icon: GraduationCap },
  { id: 'dictation', label: '单词默写', href: '/dictation', icon: PenLine },
  { id: 'phonetics', label: '音标练习', href: '/phonetics', icon: Mic },
  { id: 'reading', label: '文章阅读', href: '/reading', icon: BookOpenText },
  { id: 'radio', label: '听力广场', href: '/radio', icon: Headphones },
  { id: 'translate', label: '句子翻译', href: '/translate', icon: Languages },
  { id: 'dictionary', label: '单词查询', href: '/dictionary', icon: DictionaryIcon },
  { id: 'books', label: '词库管理', href: '/books', icon: Library },
  { id: 'errors', label: '生错词本', href: '/errors', icon: BookMarked },
  { id: 'roots', label: '词根词缀', href: '/roots', icon: Sprout },
  { id: 'grammar', label: '基础语法', href: '/grammar', icon: SpellCheck },
  { id: 'phonetics-learn', label: '音标学习', href: '/phonetics/learn', icon: PhoneticLearnIcon },
]

const MODULE_MAP = new Map<string, DockModuleItem>(ALL_MODULES.map((m) => [m.id, m]))

/** 保证 12 个模块在常驻栏与工具箱之间不重不漏 */
function normalizeDockLists(rawPinned: string[] | undefined, rawFolder: string[] | undefined) {
  const seen = new Set<string>()
  const pinned: string[] = []
  const folder: string[] = []

  for (const id of rawPinned ?? DEFAULT_DOCK_PINNED_IDS) {
    if (MODULE_MAP.has(id) && !seen.has(id)) {
      seen.add(id)
      pinned.push(id)
    }
  }
  for (const id of rawFolder ?? DEFAULT_DOCK_FOLDER_IDS) {
    if (MODULE_MAP.has(id) && !seen.has(id)) {
      seen.add(id)
      folder.push(id)
    }
  }
  for (const m of ALL_MODULES) {
    if (!seen.has(m.id)) {
      seen.add(m.id)
      folder.push(m.id)
    }
  }
  return { pinned, folder }
}

type DropTarget =
  | { zone: 'dock'; index: number }
  | { zone: 'folder'; index: number }
  | { zone: 'folder-icon' }
  | null

const BASE_SIZE = 42
const PEAK_SIZE = 64
const EFFECT_RADIUS = 128

const SQUIRCLE_STYLE: React.CSSProperties = {
  borderRadius: '26%',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.26), 0 2px 8px -2px rgba(0,0,0,0.14)',
}

/** 统色调磨砂玻璃图标样式：基于皮肤语义色自适应全部 6 套深/浅皮肤 */
function dockTileClass(active: boolean, emphasized = false): string {
  if (active) {
    return 'bg-primary/18 border border-primary/45 text-primary shadow-[0_4px_14px_-4px_rgb(var(--primary-rgb)/0.36)]'
  }
  if (emphasized) {
    return 'bg-primary/12 border border-primary/30 text-primary group-hover/dock:bg-primary/18 group-hover/dock:border-primary/45'
  }
  return 'bg-card border border-border text-muted-foreground group-hover/dock:text-primary group-hover/dock:bg-primary/12 group-hover/dock:border-primary/40'
}

export function AppDock() {
  const pathname = usePathname()
  const router = useRouter()
  const navLayout = useWorkspaceStore((s) => s.navLayout)
  const dockAutoHide = useWorkspaceStore((s) => s.dockAutoHide)
  const dockPinnedIds = useWorkspaceStore((s) => s.dockPinnedIds)
  const dockFolderIds = useWorkspaceStore((s) => s.dockFolderIds)
  const setNavLayout = useWorkspaceStore((s) => s.setNavLayout)
  const setDockLayout = useWorkspaceStore((s) => s.setDockLayout)
  const resetDockLayout = useWorkspaceStore((s) => s.resetDockLayout)
  const setSettingsModalOpen = useWorkspaceStore((s) => s.setSettingsModalOpen)

  const [folderOpen, setFolderOpen] = useState(false)
  const [hoveredDock, setHoveredDock] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget>(null)

  const dockBarRef = useRef<HTMLDivElement>(null)
  const iconRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { pinned, folder } = useMemo(
    () => normalizeDockLists(dockPinnedIds, dockFolderIds),
    [dockPinnedIds, dockFolderIds]
  )

  const isCustomized = useMemo(() => {
    if (pinned.length !== DEFAULT_DOCK_PINNED_IDS.length || folder.length !== DEFAULT_DOCK_FOLDER_IDS.length) {
      return true
    }
    return (
      pinned.some((id, i) => id !== DEFAULT_DOCK_PINNED_IDS[i]) ||
      folder.some((id, i) => id !== DEFAULT_DOCK_FOLDER_IDS[i])
    )
  }, [pinned, folder])

  const resetMagnification = useCallback(() => {
    iconRefs.current.forEach((el) => {
      el.style.width = `${BASE_SIZE}px`
      el.style.height = `${BASE_SIZE}px`
      el.style.transform = 'translateY(0px)'
    })
  }, [])

  const handleDockMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (draggingId) return
      const mouseX = e.clientX
      iconRefs.current.forEach((el) => {
        const rect = el.getBoundingClientRect()
        const centerX = rect.left + rect.width / 2
        const dist = Math.abs(mouseX - centerX)
        if (dist < EFFECT_RADIUS) {
          const factor = 0.5 * (1 + Math.cos((Math.PI * dist) / EFFECT_RADIUS))
          const size = BASE_SIZE + (PEAK_SIZE - BASE_SIZE) * factor
          el.style.width = `${size.toFixed(1)}px`
          el.style.height = `${size.toFixed(1)}px`
          el.style.transform = `translateY(${(-factor * 9).toFixed(1)}px)`
        } else {
          el.style.width = `${BASE_SIZE}px`
          el.style.height = `${BASE_SIZE}px`
          el.style.transform = 'translateY(0px)'
        }
      })
    },
    [draggingId]
  )

  const showDock = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    setHoveredDock(true)
  }, [])

  const scheduleHideDock = useCallback(() => {
    resetMagnification()
    if (!dockAutoHide || folderOpen || draggingId) return
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      setHoveredDock(false)
    }, 380)
  }, [dockAutoHide, folderOpen, draggingId, resetMagnification])

  // 点击外部或按 Escape 关闭学习工具箱弹窗
  useEffect(() => {
    if (!folderOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (!dockBarRef.current?.contains(e.target as Node)) {
        setFolderOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFolderOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [folderOpen])

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    }
  }, [])

  /** 执行拖放移动：支持 Dock 内排序、拖入工具箱、从工具箱拖回 Dock、工具箱内排序 */
  const commitMove = useCallback(
    (sourceId: string, target: DropTarget) => {
      if (!target || !MODULE_MAP.has(sourceId)) return

      const nextPinned = pinned.filter((id) => id !== sourceId)
      const nextFolder = folder.filter((id) => id !== sourceId)

      if (target.zone === 'folder-icon') {
        nextFolder.push(sourceId)
        setDockLayout(nextPinned, nextFolder)
        return
      }

      if (target.zone === 'dock') {
        const wasInPinned = pinned.indexOf(sourceId)
        let insertIdx = target.index
        if (wasInPinned !== -1 && wasInPinned < insertIdx) {
          insertIdx -= 1
        }
        insertIdx = Math.max(0, Math.min(nextPinned.length, insertIdx))
        nextPinned.splice(insertIdx, 0, sourceId)
        setDockLayout(nextPinned, nextFolder)
        return
      }

      if (target.zone === 'folder') {
        const wasInFolder = folder.indexOf(sourceId)
        let insertIdx = target.index
        if (wasInFolder !== -1 && wasInFolder < insertIdx) {
          insertIdx -= 1
        }
        insertIdx = Math.max(0, Math.min(nextFolder.length, insertIdx))
        nextFolder.splice(insertIdx, 0, sourceId)
        setDockLayout(nextPinned, nextFolder)
      }
    },
    [pinned, folder, setDockLayout]
  )

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
    resetMagnification()
    setDraggingId(id)
  }

  const handleDragEnd = () => {
    setDraggingId(null)
    setDropTarget(null)
  }

  if (navLayout !== 'dock' || isChromelessRoute(pathname)) return null

  const navigateTo = (href: string) => {
    if (href === '/learn') {
      useWorkspaceStore.getState().setShouldAutoStartLearn(false)
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('lingualoop_auto_start_learn')
      }
    } else if (href === '/dictation') {
      useWorkspaceStore.getState().setShouldAutoStartDictation(false)
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('lingualoop_auto_start_dictation')
      }
    }
    setFolderOpen(false)
    router.push(href)
  }

  const isFolderActive = folder.some((id) => MODULE_MAP.get(id)?.href === pathname)
  const dockVisible = !dockAutoHide || hoveredDock || folderOpen || Boolean(draggingId)

  const registerIconRef = (id: string) => (node: HTMLDivElement | null) => {
    if (node) iconRefs.current.set(id, node)
    else iconRefs.current.delete(id)
  }

  const renderStaticDockButton = (opts: {
    id: string
    label: string
    active: boolean
    emphasized?: boolean
    onClick: () => void
    logoSrc?: string
    Icon?: React.ComponentType<{ className?: string }>
    ringHighlight?: boolean
    dragProps?: React.HTMLAttributes<HTMLButtonElement>
  }) => (
    <button
      type="button"
      onClick={opts.onClick}
      aria-label={opts.label}
      {...opts.dragProps}
      className="group/dock relative flex flex-col items-center cursor-pointer focus:outline-none"
    >
      {!draggingId && (
        <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 translate-y-1 opacity-0 group-hover/dock:opacity-100 group-hover/dock:translate-y-0 transition-all duration-150 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium bg-sidebar text-foreground border border-border shadow-lg">
          {opts.label}
        </span>
      )}
      {opts.ringHighlight && (
        <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium bg-primary text-primary-foreground shadow-lg">
          松手放入工具箱
        </span>
      )}
      <div
        ref={registerIconRef(opts.id)}
        style={{
          width: `${BASE_SIZE}px`,
          height: `${BASE_SIZE}px`,
          ...SQUIRCLE_STYLE,
        }}
        className={`flex items-center justify-center shrink-0 transition-[width,height,transform,background-color,border-color,color,box-shadow] duration-150 ease-out will-change-[width,height,transform] ${dockTileClass(
          opts.active,
          opts.emphasized
        )} ${opts.ringHighlight ? 'ring-2 ring-primary ring-offset-2 ring-offset-sidebar scale-110' : ''}`}
      >
        {opts.logoSrc ? (
          <img src={opts.logoSrc} alt="" className="w-[62%] h-[62%] object-contain pointer-events-none" />
        ) : (
          opts.Icon && <opts.Icon className="w-[48%] h-[48%] pointer-events-none" />
        )}
      </div>
      <span
        className={`mt-1 size-1 rounded-full bg-primary transition-opacity duration-150 ${
          opts.active ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </button>
  )

  return (
    <>
      {/* 自动隐藏模式下的底部唤醒热区 */}
      {dockAutoHide && !dockVisible && (
        <div
          onMouseEnter={showDock}
          onClick={showDock}
          className="fixed inset-x-0 bottom-0 h-5 z-40 flex items-end justify-center pb-1.5 cursor-pointer"
          aria-label="呼出底部导航栏"
        >
          <span className="w-20 h-1 rounded-full bg-foreground/25 hover:bg-primary/60 transition-colors" />
        </div>
      )}

      {/* 底部 macOS Dock 容器 */}
      <div
        className={`fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 pointer-events-none transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          dockVisible ? 'translate-y-0 opacity-100' : 'translate-y-[calc(100%+20px)] opacity-0'
        }`}
      >
        <div
          ref={dockBarRef}
          onMouseEnter={showDock}
          onMouseMove={handleDockMouseMove}
          onMouseLeave={scheduleHideDock}
          role="navigation"
          aria-label="底部主导航"
          className="pointer-events-auto relative flex items-end gap-1.5 px-3 py-2 rounded-2xl border border-border bg-sidebar/90 backdrop-blur-xl shadow-[0_12px_32px_-10px_rgba(0,0,0,0.24)] max-w-[96vw]"
        >
          {/* 固定左锚点：首页 */}
          <div className="relative flex flex-col items-center">
            {renderStaticDockButton({
              id: 'home',
              label: '首页',
              logoSrc: '/logo111.png',
              active: pathname === '/',
              emphasized: true,
              onClick: () => navigateTo('/'),
            })}
          </div>

          <div className="w-px h-7 self-center mx-0.5 bg-border shrink-0" />

          {/* 可自定义拖动排序与进出工具箱的 Dock 主区 */}
          <div
            onDragOver={(e) => {
              if (!draggingId) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              if (pinned.length === 0) {
                setDropTarget({ zone: 'dock', index: 0 })
              }
            }}
            onDrop={(e) => {
              e.preventDefault()
              const sourceId = e.dataTransfer.getData('text/plain') || draggingId
              if (sourceId && dropTarget?.zone === 'dock') {
                commitMove(sourceId, dropTarget)
              } else if (sourceId && pinned.length === 0) {
                commitMove(sourceId, { zone: 'dock', index: 0 })
              }
              handleDragEnd()
            }}
            className="flex items-end gap-1.5"
          >
            {pinned.length === 0 && (
              <div
                className={`h-[42px] px-3 mb-2 rounded-xl border border-dashed flex items-center justify-center text-xs transition-colors ${
                  dropTarget?.zone === 'dock'
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border text-muted-foreground'
                }`}
              >
                拖放图标到此处
              </div>
            )}

            {pinned.map((id, idx) => {
              const item = MODULE_MAP.get(id)
              if (!item) return null
              const Icon = item.icon
              const isActive = pathname === item.href
              const isDragging = draggingId === id
              const showBeforeBar = dropTarget?.zone === 'dock' && dropTarget.index === idx
              const showAfterBar =
                dropTarget?.zone === 'dock' && idx === pinned.length - 1 && dropTarget.index === pinned.length

              return (
                <div
                  key={id}
                  onDragOver={(e) => {
                    if (!draggingId) return
                    e.preventDefault()
                    e.stopPropagation()
                    e.dataTransfer.dropEffect = 'move'
                    const rect = e.currentTarget.getBoundingClientRect()
                    const insertIdx = e.clientX < rect.left + rect.width / 2 ? idx : idx + 1
                    setDropTarget({ zone: 'dock', index: insertIdx })
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    const sourceId = e.dataTransfer.getData('text/plain') || draggingId
                    if (sourceId && dropTarget?.zone === 'dock') {
                      commitMove(sourceId, dropTarget)
                    }
                    handleDragEnd()
                  }}
                  className="relative flex items-end"
                >
                  {showBeforeBar && (
                    <span className="w-0.5 h-10 mb-2 mr-1 rounded-full bg-primary shadow-[0_0_8px_rgb(var(--primary-rgb)/0.8)] shrink-0" />
                  )}

                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => handleDragStart(e, id)}
                    onDragEnd={handleDragEnd}
                    onClick={() => navigateTo(item.href)}
                    aria-label={item.label}
                    className={`group/dock relative flex flex-col items-center cursor-grab active:cursor-grabbing focus:outline-none transition-opacity ${
                      isDragging ? 'opacity-35' : 'opacity-100'
                    }`}
                  >
                    {!draggingId && (
                      <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 translate-y-1 opacity-0 group-hover/dock:opacity-100 group-hover/dock:translate-y-0 transition-all duration-150 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-medium bg-sidebar text-foreground border border-border shadow-lg">
                        {item.label}
                      </span>
                    )}
                    <div
                      ref={registerIconRef(id)}
                      style={{
                        width: `${BASE_SIZE}px`,
                        height: `${BASE_SIZE}px`,
                        ...SQUIRCLE_STYLE,
                      }}
                      className={`flex items-center justify-center shrink-0 transition-[width,height,transform,background-color,border-color,color,box-shadow] duration-150 ease-out will-change-[width,height,transform] ${dockTileClass(
                        isActive
                      )}`}
                    >
                      <Icon className="w-[48%] h-[48%] pointer-events-none" />
                    </div>
                    <span
                      className={`mt-1 size-1 rounded-full bg-primary transition-opacity duration-150 ${
                        isActive ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  </button>

                  {showAfterBar && (
                    <span className="w-0.5 h-10 mb-2 ml-1 rounded-full bg-primary shadow-[0_0_8px_rgb(var(--primary-rgb)/0.8)] shrink-0" />
                  )}
                </div>
              )
            })}
          </div>

          <div className="w-px h-7 self-center mx-0.5 bg-border shrink-0" />

          {/* 学习工具箱文件夹（支持直接把 Dock 图标拖进来，或打开后拖出去/重排） */}
          <div className="relative flex flex-col items-center">
            {renderStaticDockButton({
              id: 'folder',
              label: `学习工具箱 (${folder.length})`,
              Icon: LayoutGrid,
              active: isFolderActive || folderOpen,
              ringHighlight: dropTarget?.zone === 'folder-icon',
              onClick: () => setFolderOpen((v) => !v),
              dragProps: {
                onDragOver: (e) => {
                  if (!draggingId) return
                  e.preventDefault()
                  e.stopPropagation()
                  e.dataTransfer.dropEffect = 'move'
                  setDropTarget({ zone: 'folder-icon' })
                },
                onDragLeave: () => {
                  setDropTarget((prev) => (prev?.zone === 'folder-icon' ? null : prev))
                },
                onDrop: (e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  const sourceId = e.dataTransfer.getData('text/plain') || draggingId
                  if (sourceId) commitMove(sourceId, { zone: 'folder-icon' })
                  handleDragEnd()
                },
              },
            })}

            {/* 学习工具箱弹出面板 */}
            <div
              onDragOver={(e) => {
                if (!draggingId) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (folder.length === 0) {
                  setDropTarget({ zone: 'folder', index: 0 })
                }
              }}
              onDrop={(e) => {
                e.preventDefault()
                const sourceId = e.dataTransfer.getData('text/plain') || draggingId
                if (sourceId && dropTarget?.zone === 'folder') {
                  commitMove(sourceId, dropTarget)
                } else if (sourceId) {
                  commitMove(sourceId, { zone: 'folder', index: folder.length })
                }
                handleDragEnd()
              }}
              className={`absolute bottom-[68px] left-1/2 -translate-x-1/2 w-[264px] p-3 rounded-2xl border bg-sidebar/95 backdrop-blur-xl shadow-2xl origin-bottom transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                dropTarget?.zone === 'folder' ? 'border-primary/60' : 'border-border'
              } ${
                folderOpen
                  ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 scale-90 translate-y-2 pointer-events-none'
              }`}
            >
              <div className="px-1 pb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-medium text-foreground">学习工具箱</span>
                  <span className="text-[11px] text-muted-foreground">{folder.length} 项</span>
                </div>
                {isCustomized && (
                  <button
                    type="button"
                    onClick={resetDockLayout}
                    title="恢复默认图标排布"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    恢复默认
                  </button>
                )}
              </div>

              {folder.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                  把下方 Dock 图标拖到这里即可收纳
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {folder.map((id, idx) => {
                    const sub = MODULE_MAP.get(id)
                    if (!sub) return null
                    const SubIcon = sub.icon
                    const subActive = pathname === sub.href
                    const isDragging = draggingId === id
                    const isDropHere = dropTarget?.zone === 'folder' && dropTarget.index === idx

                    return (
                      <button
                        key={id}
                        type="button"
                        draggable
                        onDragStart={(e) => handleDragStart(e, id)}
                        onDragEnd={handleDragEnd}
                        onDragOver={(e) => {
                          if (!draggingId) return
                          e.preventDefault()
                          e.stopPropagation()
                          e.dataTransfer.dropEffect = 'move'
                          setDropTarget({ zone: 'folder', index: idx })
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          const sourceId = e.dataTransfer.getData('text/plain') || draggingId
                          if (sourceId) commitMove(sourceId, { zone: 'folder', index: idx })
                          handleDragEnd()
                        }}
                        onClick={() => navigateTo(sub.href)}
                        className={`flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all cursor-grab active:cursor-grabbing ${
                          isDragging ? 'opacity-35' : ''
                        } ${
                          isDropHere
                            ? 'ring-2 ring-primary bg-primary/10'
                            : subActive
                              ? 'bg-primary/12 text-primary'
                              : 'hover:bg-muted text-foreground'
                        }`}
                      >
                        <span
                          style={SQUIRCLE_STYLE}
                          className={`size-10 flex items-center justify-center shrink-0 border transition-colors ${
                            subActive
                              ? 'bg-primary/18 border-primary/45 text-primary'
                              : 'bg-card border-border text-muted-foreground'
                          }`}
                        >
                          <SubIcon className="size-4.5 pointer-events-none" />
                        </span>
                        <span className="text-[11px] leading-none font-medium truncate max-w-full">
                          {sub.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="mt-2.5 pt-2 border-t border-border text-[11px] text-muted-foreground/80 text-center">
                拖动图标可调整顺序，或直接拖入 / 拖出工具箱
              </div>
            </div>
          </div>

          {/* 固定右锚点：偏好设置 / 切回左侧菜单 */}
          <div className="relative flex flex-col items-center">
            {renderStaticDockButton({
              id: 'settings',
              label: '偏好设置',
              Icon: Settings,
              active: false,
              onClick: () => {
                setFolderOpen(false)
                setSettingsModalOpen(true)
              },
            })}
          </div>

          <div className="relative flex flex-col items-center">
            {renderStaticDockButton({
              id: 'switch-sidebar',
              label: '切回左侧菜单',
              Icon: PanelLeft,
              active: false,
              onClick: () => {
                setFolderOpen(false)
                setNavLayout('sidebar')
              },
            })}
          </div>
        </div>
      </div>
    </>
  )
}
