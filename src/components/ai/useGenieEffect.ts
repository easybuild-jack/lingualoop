'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export type GenieTargetSlot = 'ai' | 'speaking' | 'lookup'

type GeniePhase = 'closed' | 'opening' | 'open' | 'closing'

interface UseGenieEffectOptions {
  isOpen: boolean
  /** 对应右侧正半圆内的目标槽位，用于精准对准吸入口并联动半圆自动张开 */
  targetSlot?: GenieTargetSlot
  onExitComplete?: () => void
  /** 收起时长（ms），默认 520（更从容丝滑） */
  closeDurationMs?: number
  /** 展开时长（ms），默认 400 */
  openDurationMs?: number
  /** 收口成细线时的目标高度（px），默认 6px */
  mouthHeightPx?: number
}

/* ------------------------------------------------------------------ */
/* 轻量发布订阅：窗口展开/收起时通知右侧正半圆自动张开迎接并高亮对应槽位  */
/* ------------------------------------------------------------------ */
type DockListener = (activeSlot: GenieTargetSlot | null) => void
const dockListeners = new Set<DockListener>()
let activeDockSlot: GenieTargetSlot | null = null
let activeDockReleaseTimer: ReturnType<typeof setTimeout> | null = null

function notifyDockSlot(slot: GenieTargetSlot | null, holdMs = 0) {
  if (activeDockReleaseTimer) {
    clearTimeout(activeDockReleaseTimer)
    activeDockReleaseTimer = null
  }
  const emit = (next: GenieTargetSlot | null) => {
    if (activeDockSlot === next) return
    activeDockSlot = next
    dockListeners.forEach((fn) => fn(next))
  }
  if (slot !== null || holdMs <= 0) {
    emit(slot)
  } else {
    activeDockReleaseTimer = setTimeout(() => {
      activeDockReleaseTimer = null
      emit(null)
    }, holdMs)
  }
}

export function subscribeGenieDock(listener: DockListener): () => void {
  dockListeners.add(listener)
  listener(activeDockSlot)
  return () => {
    dockListeners.delete(listener)
  }
}

/* ------------------------------------------------------------------ */
/* S 形细线漏斗曲线计算                                                 */
/* ------------------------------------------------------------------ */
// 12 段（26 顶点）：对 700px 高的大窗口（如口语陪练）也能保持丝滑无折角的 S 形曲线
const SEGMENTS = 12
const CURVE_TABLE: readonly number[] = Array.from(
  { length: SEGMENTS + 1 },
  (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / SEGMENTS)
)
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const SLOT_OFFSET_Y: Record<GenieTargetSlot, number> = {
  ai: -48,
  speaking: 0,
  lookup: 48,
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

/**
 * macOS 神奇效果（Genie）向右吸入右侧正半圆浮标：
 * - 三阶段平滑过渡：右缘先柔滑收成细线形成 S 形漏斗 → 左缘跟进压成整条细线 → 细线顺滑钻入张开的半圆对应槽位；
 * - 展开时完全逆向从对应槽位涌出；
 * - useLayoutEffect 消除首帧闪烁，动画期间隔离 layout/paint 保证高帧率丝滑。
 */
function applyGenieFrame(
  el: HTMLElement,
  rect: { left: number; top: number; width: number; height: number },
  progress: number, // 0 = 完整展开, 1 = 完全吸入右侧半圆
  mouthHeightPx: number,
  targetSlot?: GenieTargetSlot
) {
  const viewportW = window.innerWidth
  const viewportH = window.innerHeight
  const W = Math.max(1, rect.width)
  const H = Math.max(1, rect.height)

  const slotOffset = targetSlot ? SLOT_OFFSET_Y[targetSlot] : 0
  const mouthCenterY = viewportH / 2 + slotOffset - rect.top
  const mouthTop = mouthCenterY - mouthHeightPx / 2
  const mouthBot = mouthCenterY + mouthHeightPx / 2

  // 阶段 1（0 ~ 0.45）：窗口右缘平滑收口到细线，拉出清晰的 S 形漏斗
  const rightPinch = easeInOutSine(clamp(progress / 0.45, 0, 1))
  // 阶段 2（0.24 ~ 0.82）：左缘柔滑跟进收拢，整张窗口压缩成一条细线
  const leftPinch = progress <= 0.24 ? 0 : easeInOutSine(clamp((progress - 0.24) / 0.58, 0, 1))
  // 阶段 3（0.18 ~ 1.0）：用 easeInOutQuad 让细线起步柔和、中段顺畅、钻入自然
  const slide = progress <= 0.18 ? 0 : easeInOutQuad(clamp((progress - 0.18) / 0.82, 0, 1))

  const totalTravelX = Math.max(W, viewportW - rect.left)
  const tx = slide * totalTravelX
  const maxLocalX = clamp(viewportW - (rect.left + tx), 0, W)

  if (maxLocalX <= 1 || progress >= 0.995) {
    el.style.transform = `translate3d(${Math.round(tx)}px, 0, 0)`
    el.style.clipPath = `polygon(0px ${Math.round(mouthTop)}px, 0px ${Math.round(mouthBot)}px, 0px ${Math.round(mouthBot)}px)`
    el.style.opacity = '0'
    return
  }

  const totalPts = (SEGMENTS + 1) * 2
  const points = new Array<string>(totalPts)

  for (let i = 0; i <= SEGMENTS; i++) {
    const xStr = Math.round((i / SEGMENTS) * maxLocalX)
    const weight = lerp(leftPinch, rightPinch, CURVE_TABLE[i])
    const yTop = Math.round(lerp(0, mouthTop, weight))
    const yBot = Math.round(lerp(H, mouthBot, weight))

    points[i] = `${xStr}px ${yTop}px`
    points[totalPts - 1 - i] = `${xStr}px ${yBot}px`
  }

  el.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`
  el.style.clipPath = `polygon(${points.join(',')})`
  // 保持 100% 不透明直到细线尾部真正钻进张开的右侧半圆口内
  const opacity = maxLocalX < 32 ? clamp(maxLocalX / 32, 0, 1) : 1
  el.style.opacity = opacity.toFixed(2)
}

function clearGenieStyles(el: HTMLElement | null) {
  if (!el) return
  el.style.transform = ''
  el.style.clipPath = ''
  el.style.opacity = ''
  el.style.contain = ''
}

export function useGenieEffect({
  isOpen,
  targetSlot,
  onExitComplete,
  closeDurationMs = 520,
  openDurationMs = 400,
  mouthHeightPx = 6,
}: UseGenieEffectOptions) {
  const elRef = useRef<HTMLDivElement>(null)
  const onExitRef = useRef(onExitComplete)
  useEffect(() => {
    onExitRef.current = onExitComplete
  }, [onExitComplete])

  const [phase, setPhase] = useState<GeniePhase>(isOpen ? 'open' : 'closed')
  const [prevOpen, setPrevOpen] = useState(isOpen)

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen)
    setPhase(isOpen ? 'opening' : 'closing')
  }

  useIsomorphicLayoutEffect(() => {
    const el = elRef.current
    if (!el) return

    if (phase === 'open') {
      clearGenieStyles(el)
      return
    }
    if (phase === 'closed') return

    const isClosing = phase === 'closing'
    const duration = isClosing ? closeDurationMs : openDurationMs

    // 联动右侧正半圆自动张开迎接吸入 / 送出展开
    if (targetSlot) {
      notifyDockSlot(targetSlot)
    }

    clearGenieStyles(el)
    const domRect = el.getBoundingClientRect()
    const baseRect = {
      left: domRect.left,
      top: domRect.top,
      width: domRect.width,
      height: domRect.height,
    }

    el.style.contain = 'layout paint'
    applyGenieFrame(el, baseRect, isClosing ? 0 : 1, mouthHeightPx, targetSlot)

    let rafId = 0
    const startTime = performance.now()

    const tick = (now: number) => {
      const rawT = clamp((now - startTime) / duration, 0, 1)
      const progress = isClosing ? rawT : 1 - rawT
      applyGenieFrame(el, baseRect, progress, mouthHeightPx, targetSlot)

      if (rawT < 1) {
        rafId = requestAnimationFrame(tick)
      } else if (isClosing) {
        setPhase('closed')
        onExitRef.current?.()
        // 细线钻入后再停顿 180ms 让半圆优雅合上
        if (targetSlot) notifyDockSlot(null, 180)
      } else {
        clearGenieStyles(el)
        setPhase('open')
        if (targetSlot) notifyDockSlot(null, 120)
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(rafId)
    }
  }, [phase, targetSlot, closeDurationMs, openDurationMs, mouthHeightPx])

  return {
    elRef,
    shouldRender: phase !== 'closed',
    isAnimating: phase === 'opening' || phase === 'closing',
    phase,
  }
}
