'use client'

import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigationStore } from '@/store/useNavigationStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { getCloudSession, isCloudMode, subscribeCloudMode } from '@/core/cloud/config'
import { isChromelessRoute } from '@/lib/chromelessRoutes'

/**
 * 页面平滑过渡与加载遮罩
 * 核心优化：
 * 1. 采用 fixed 定位固定在右侧主视口，彻底隔离 <main> 内部滚动条变化与 scrollTop 瞬移导致的卡片位移与抖动；
 * 2. 采用 Framer Motion AnimatePresence 驱动关闭退场动画，实现 60/120fps 硬件加速的微缩放（scale 1 -> 0.96）与透明度淡出；
 * 3. 避免在渐隐层内部使用 backdrop-filter，杜绝 GPU 合成重绘频闪，带来极致丝滑的离场体验。
 */
export function PageTransitionWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isLoading = useNavigationStore((s) => s.isLoading)
  const loadingText = useNavigationStore((s) => s.loadingText) || '数据加载中...'
  const navLayout = useWorkspaceStore((s) => s.navLayout)
  const dockAutoHide = useWorkspaceStore((s) => s.dockAutoHide)
  const [hydrated, setHydrated] = useState(false)
  const needsLogin = useSyncExternalStore(
    subscribeCloudMode,
    () => isCloudMode() && !getCloudSession() && !isChromelessRoute(pathname),
    () => false
  )

  useEffect(() => {
    setHydrated(true)
  }, [])

  // 客户端路由切换期间若未登录且目标为业务页，阻止挂载业务页面，避免触发未登录状态下的云端请求
  const blockContent = hydrated && needsLogin

  return (
    <div className="w-full min-h-full shrink-0 flex flex-col relative">
      <AnimatePresence>
        {isLoading && (
          <motion.div
            key="page-loading-veil"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{
              opacity: 0,
              transition: { duration: 0.28, ease: 'easeOut' },
            }}
            className={`fixed top-0 bottom-0 left-0 ${
              navLayout === 'dock' ? '' : 'md:left-56'
            } right-0 z-50 flex items-center justify-center select-none pointer-events-auto`}
            style={{ backgroundColor: 'var(--background)', willChange: 'opacity' }}
          >
            <div className="flex flex-col items-center gap-4">
              <div className="relative flex items-center justify-center">
                <div className="size-14 rounded-full border-2 border-border border-t-primary animate-spin" />
                <img
                  src="/logo111.png"
                  alt="LinguaLoop"
                  className="size-7 object-contain absolute select-none pointer-events-none"
                />
              </div>
              <span className="text-muted-foreground text-sm">{loadingText}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 真实页面内容：稳态渲染在底层，等遮罩淡出后已完全就绪 */}
      {!blockContent && (
        <div
          className={`w-full min-h-full shrink-0 flex flex-col relative ${
            navLayout === 'dock' &&
            !dockAutoHide &&
            !isChromelessRoute(pathname) &&
            pathname !== '/roots'
              ? 'pb-24'
              : ''
          }`}
        >
          {children}
        </div>
      )}
    </div>
  )
}
