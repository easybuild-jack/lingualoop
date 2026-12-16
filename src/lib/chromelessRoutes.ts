/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

/**
 * 不显示全局侧边栏、AI 悬浮入口等应用外壳的独立页面（如首页、登录页）。
 * 统一在这里维护，避免各个外壳组件各自硬编码路径。
 */
const CHROMELESS_ROUTES = ['/', '/login', '/learn-preview']

export function isChromelessRoute(pathname: string | null): boolean {
  if (!pathname) return false
  return CHROMELESS_ROUTES.some((route) =>
    route === '/' ? pathname === '/' : pathname === route || pathname.startsWith(`${route}/`)
  )
}

