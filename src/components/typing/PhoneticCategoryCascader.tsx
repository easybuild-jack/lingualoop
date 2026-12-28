'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Check } from 'lucide-react'
import type { PhoneticPracticeCategory, PhoneticSource } from '@/lib/phoneticPractice'

export interface CascaderCategoryOption {
  value: PhoneticPracticeCategory
  label: string
  count: number
}

export interface CascaderSourceGroup {
  source: PhoneticSource
  label: string
  count: number
  categories: CascaderCategoryOption[]
}

interface PhoneticCategoryCascaderProps {
  source: PhoneticSource
  category: PhoneticPracticeCategory
  groups: CascaderSourceGroup[]
  onChange: (nextSource: PhoneticSource, nextCategory: PhoneticPracticeCategory) => void
  className?: string
}

/**
 * 音标练习一二级级联下拉：
 * - 一级（左栏）：国际音标 / 组合音标
 * - 二级（右栏）：各自对应的音标分类
 */
export function PhoneticCategoryCascader({
  source,
  category,
  groups,
  onChange,
  className = '',
}: PhoneticCategoryCascaderProps) {
  const [open, setOpen] = useState(false)
  const [activeSource, setActiveSource] = useState<PhoneticSource>(source)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open])

  const currentGroup = useMemo(
    () => groups.find((g) => g.source === source) ?? groups[0],
    [groups, source]
  )

  const currentCategory = useMemo(
    () =>
      currentGroup?.categories.find((c) => c.value === category) ??
      currentGroup?.categories[0],
    [currentGroup, category]
  )

  const previewGroup = useMemo(
    () => groups.find((g) => g.source === activeSource) ?? groups[0],
    [groups, activeSource]
  )

  const triggerLabel = useMemo(() => {
    if (!currentGroup || !currentCategory) return '—'
    if (currentCategory.value === 'all') {
      return `${currentGroup.label} (${currentGroup.count})`
    }
    return `${currentGroup.label} · ${currentCategory.label} (${currentCategory.count})`
  }, [currentGroup, currentCategory])

  const handleToggleOpen = () => {
    if (open) {
      setOpen(false)
    } else {
      setActiveSource(source)
      setOpen(true)
    }
  }

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-haspopup="menu"
        aria-expanded={open}
        className="group inline-flex items-center gap-1 h-8 pl-2.5 pr-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
      >
        <span className="truncate max-w-[180px] sm:max-w-[220px]">{triggerLabel}</span>
        <ChevronDown
          className={`size-3.5 opacity-60 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && previewGroup && (
        <div
          role="menu"
          aria-label="选择音标类型与分类"
          className="absolute top-[calc(100%+4px)] left-0 z-[80] flex rounded-lg border border-border bg-sidebar shadow-[0_12px_32px_rgba(0,0,0,0.35)] overflow-hidden"
        >
          {/* 一级菜单：国际音标 / 组合音标 */}
          <div className="w-[136px] p-1 border-r border-border flex flex-col gap-0.5 shrink-0">
            {groups.map((group) => {
              const isPreviewing = group.source === activeSource
              const isCurrentSource = group.source === source
              return (
                <button
                  key={group.source}
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => setActiveSource(group.source)}
                  onClick={() => setActiveSource(group.source)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-sm text-left transition-colors cursor-pointer ${
                    isPreviewing
                      ? 'bg-muted/80 text-foreground font-medium'
                      : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                  }`}
                >
                  <span className={`whitespace-nowrap ${isCurrentSource ? 'text-primary' : ''}`}>
                    {group.label} ({group.count})
                  </span>
                  <ChevronRight className="size-3.5 opacity-60 shrink-0" />
                </button>
              )
            })}
          </div>

          {/* 二级菜单：当前一级下的具体分类 */}
          <div className="min-w-[152px] p-1 flex flex-col gap-0.5">
            {previewGroup.categories.map((cat) => {
              const isSelected =
                previewGroup.source === source && cat.value === category
              return (
                <button
                  key={cat.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    onChange(previewGroup.source, cat.value)
                    setOpen(false)
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-md text-sm text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-primary/12 text-primary font-medium'
                      : 'text-foreground/85 hover:bg-muted/60 hover:text-foreground'
                  }`}
                >
                  <span className="whitespace-nowrap">
                    {cat.label} ({cat.count})
                  </span>
                  {isSelected && <Check className="size-3.5 shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
