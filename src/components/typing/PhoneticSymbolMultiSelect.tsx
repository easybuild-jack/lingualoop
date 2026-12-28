'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'

export interface PhoneticMultiSelectOption {
  id: string
  /** 卡片主文案：如 `/iː/` 或 `ai` */
  label: string
  /** 卡片副文案：如代表词 `see` 或对应读音 `/eɪ/` */
  subLabel?: string
  /** 悬停完整说明 */
  title?: string
}

interface PhoneticSymbolMultiSelectProps {
  /** 当前分类下的全部可选项（音标或字母组合） */
  options: PhoneticMultiSelectOption[]
  /** 当前已生效的选中 ID 列表（空数组表示不限，练习当前分类全部项） */
  selectedIds: string[]
  /** 未选择具体项时的按钮文案 */
  placeholder?: string
  /** 底部数量单位，如「音标」或「组合」 */
  unitLabel?: string
  /** 关闭下拉或点击应用，且选择发生变化时触发 */
  onApply: (nextIds: string[]) => void
  className?: string
}

function areSameIdSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every((id) => setB.has(id))
}

/**
 * 音标多选下拉组件（紧凑多列网格）：
 * - 勾选过程中仅更新草稿态，关闭下拉或点击「应用」时统一提交，避免频繁洗牌打断练习
 * - 全不选或全选时自动归一化为空数组（表示练习当前分类全部音标）
 */
export function PhoneticSymbolMultiSelect({
  options,
  selectedIds,
  placeholder = '选择音标',
  unitLabel = '音标',
  onApply,
  className = '',
}: PhoneticSymbolMultiSelectProps) {
  const [open, setOpen] = useState(false)
  const [draftIds, setDraftIds] = useState<string[]>(selectedIds)
  const containerRef = useRef<HTMLDivElement>(null)

  const draftSet = useMemo(() => new Set(draftIds), [draftIds])

  const normalizeIds = useCallback(
    (ids: readonly string[]): string[] => {
      if (ids.length === 0 || ids.length >= options.length) return []
      const set = new Set(ids)
      const ordered = options.filter((s) => set.has(s.id)).map((s) => s.id)
      return ordered.length >= options.length ? [] : ordered
    },
    [options]
  )

  const commitAndClose = useCallback(() => {
    const normalized = normalizeIds(draftIds)
    setOpen(false)
    if (!areSameIdSet(normalized, selectedIds)) {
      onApply(normalized)
    }
  }, [draftIds, normalizeIds, onApply, selectedIds])

  const handleToggleOpen = () => {
    if (open) {
      commitAndClose()
    } else {
      setDraftIds(selectedIds)
      setOpen(true)
    }
  }

  // 点击外部或按 Escape 时自动应用并关闭
  useEffect(() => {
    if (!open) return

    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        commitAndClose()
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        commitAndClose()
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open, commitAndClose])

  const handleToggleSymbol = (id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleSelectAll = () => {
    setDraftIds(options.map((s) => s.id))
  }

  const handleClearAll = () => {
    setDraftIds([])
  }

  // 触发器展示文案
  const triggerLabel = useMemo(() => {
    if (selectedIds.length === 0) return placeholder
    const selectedSet = new Set(selectedIds)
    const matched = options.filter((s) => selectedSet.has(s.id))
    if (matched.length === 0) return placeholder
    if (matched.length <= 2) {
      return matched.map((s) => s.label).join(' ')
    }
    return `已选 ${matched.length} 个`
  }, [selectedIds, options, placeholder])

  const isFiltered = selectedIds.length > 0
  const isAllDraftSelected = options.length > 0 && draftIds.length === options.length
  const effectiveDraftCount =
    draftIds.length === 0 ? options.length : draftIds.length

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`group inline-flex items-center gap-1 h-8 pl-2.5 pr-1.5 rounded-md text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer ${
          isFiltered
            ? 'bg-primary/12 text-primary font-medium hover:bg-primary/18'
            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
        }`}
      >
        <span className={`truncate max-w-[132px] ${isFiltered ? 'font-mono' : ''}`}>
          {triggerLabel}
        </span>
        <ChevronDown
          className={`size-3.5 opacity-60 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="选择要练习的音标"
          className="absolute top-[calc(100%+4px)] left-0 z-[80] w-[276px] max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-sidebar p-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-border text-xs">
            <span className="text-muted-foreground">
              {draftIds.length === 0
                ? '未选则练本类全部'
                : `已选 ${draftIds.length} / ${options.length}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                disabled={isAllDraftSelected}
                className="text-muted-foreground hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                全选
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                disabled={draftIds.length === 0}
                className="text-muted-foreground hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                清空
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 max-h-[260px] overflow-y-auto pr-0.5">
            {options.map((item) => {
              const checked = draftSet.has(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  title={item.title ?? item.label}
                  onClick={() => handleToggleSymbol(item.id)}
                  className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-md border transition-colors cursor-pointer ${
                    checked
                      ? 'border-primary/60 bg-primary/15 text-primary'
                      : 'border-border bg-muted/40 text-foreground hover:bg-muted/80'
                  }`}
                >
                  {checked && (
                    <Check className="size-3 absolute top-1 right-1 text-primary" />
                  )}
                  <span className="font-mono text-xs sm:text-sm font-medium leading-tight truncate max-w-full">
                    {item.label}
                  </span>
                  {item.subLabel && (
                    <span
                      className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${
                        checked ? 'text-primary/80' : 'text-muted-foreground'
                      }`}
                    >
                      {item.subLabel}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between pt-2 mt-2 border-t border-border">
            <span className="text-xs text-muted-foreground">
              本次练习 {effectiveDraftCount} 个{unitLabel}
            </span>
            <button
              type="button"
              onClick={commitAndClose}
              className="h-7 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
            >
              应用
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
