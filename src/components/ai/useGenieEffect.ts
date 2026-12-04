'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type GeniePhase = 'closed' | 'opening' | 'open' | 'closing'

interface UseGenieEffectOptions {
  isOpen: boolean
  onExitComplete?: () => void
  /** 收起时长（ms），默认 380 */
  closeDurationMs?: number
  /** 展开时长（ms），默认 300 */
  openDurationMs?: number
  /** 收口成细线时的目标高度（px），默认 6px */
  mouthHeightPx?: number
}

// 8 段（18 顶点）足够平滑且光栅化轻量；预计算 S 形余弦查找表避免热循环里重复 Math.cos
const SEGMENTS = 8
const CURVE_TABLE: readonly number[] = Array.from(
  { length: SEGMENTS + 1 },
  (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / SEGMENTS)
)
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2
}

function easeSlide(t: number): number {
  // 温和加速（1.5 次幂），避免末段 200px 在 1-2 帧内瞬移看不见钻入过程
  return Math.pow(t, 1.5)
}

/**
 * macOS 神奇效果（Genie）向右吸入右侧正半圆浮标：
 * - 三阶段曲线：右缘先收口成细线 → 左缘跟进压成整条细线 → 细线钻入右侧正半圆；
 * - 展开时完全逆向从右侧半圆涌出；
 * - useLayoutEffect 消除首帧闪烁，动画期间隔离 layout/paint 保证高帧率流畅。
 */
function applyGenieFrame(
  el: HTMLElement,
  rect: { left: number; top: number; width: number; height: number },
  progress: number, // 0 = 完整展开, 1 = 完全吸入右侧半圆
  mouthHeightPx: number
) {
  const viewportW = window.innerWidth
  const viewportH = window.innerHeight
  const W = Math.max(1, rect.width)
  const H = Math.max(1, rect.height)

  const mouthCenterY = viewportH / 2 - rect.top
  const mouthTop = mouthCenterY - mouthHeightPx / 2
  const mouthBot = mouthCenterY + mouthHeightPx / 2

  // 阶段 1（0 ~ 0.38）：窗口右缘先收口到细线，形成明显的 S 形漏斗
  const rightPinch = easeInOutSine(clamp(progress / 0.38, 0, 1))
  // 阶段 2（0.22 ~ 0.78）：左缘跟进收拢，整张窗口压缩成一条细线
  const leftPinch = progress <= 0.22 ? 0 : easeInOutSine(clamp((progress - 0.22) / 0.56, 0, 1))
  // 阶段 3（0.20 ~ 1.0）：整条细线沿轨道向右吸入右侧正半圆
  const slide = progress <= 0.2 ? 0 : easeSlide(clamp((progress - 0.2) / 0.8, 0, 1))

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
  // 保持 100% 不透明直到细线尾部真正钻进右侧 28px 半圆口内
  const opacity = maxLocalX < 28 ? clamp(maxLocalX / 28, 0, 1) : 1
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
  onExitComplete,
  closeDurationMs = 380,
  openDurationMs = 300,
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

    clearGenieStyles(el)
    const domRect = el.getBoundingClientRect()
    const baseRect = {
      left: domRect.left,
      top: domRect.top,
      width: domRect.width,
      height: domRect.height,
    }

    // 动画期间隔离重排与重绘范围，避免波及主页面
    el.style.contain = 'layout paint'
    // 首帧在浏览器绘制前同步就位，彻底消除展开瞬间的闪烁
    applyGenieFrame(el, baseRect, isClosing ? 0 : 1, mouthHeightPx)

    let rafId = 0
    const startTime = performance.now()

    const tick = (now: number) => {
      const rawT = clamp((now - startTime) / duration, 0, 1)
      const progress = isClosing ? rawT : 1 - rawT
      applyGenieFrame(el, baseRect, progress, mouthHeightPx)

      if (rawT < 1) {
        rafId = requestAnimationFrame(tick)
      } else if (isClosing) {
        setPhase('closed')
        onExitRef.current?.()
      } else {
        clearGenieStyles(el)
        setPhase('open')
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(rafId)
    }
  }, [phase, closeDurationMs, openDurationMs, mouthHeightPx])

  return {
    elRef,
    shouldRender: phase !== 'closed',
    isAnimating: phase === 'opening' || phase === 'closing',
    phase,
  }
}
