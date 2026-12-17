/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

/**
 * 应用皮肤（仅配色，不改布局/字号/间距）。
 * 任何与色彩相关的 token 都在这里集中维护，SkinApplier 会按当前选中
 * 的皮肤把这些值写进 documentElement 的 inline style 上；globals.css
 * 里的 [data-skin] 兜底规则负责首屏渲染，避免闪色。
 */

export interface SkinTokens {
  /** 主背景（body / 主内容区） */
  background: string
  /** 主前景文字色（可选，浅色模式下为深字） */
  foreground?: string
  /** 侧栏背景（与主背景区分，营造层次） */
  sidebarBg: string
  /** 品牌主色 —— Tailwind 的 text-primary / bg-primary / border-primary */
  primary: string
  /** 拆成 r g b 的数字串，配合 rgb(var(--primary-rgb) / 0.x) 拼光晕 */
  primaryRgb: string
  /** 主色的 hover 态 */
  primaryHover: string
  /** focus 环颜色 */
  ring: string
  /** glass-card / 工具栏玻璃面板背景 */
  card: string
  /** 卡片前景色（可选） */
  cardForeground?: string
  /** 玻璃面板描边 */
  border: string
  /** 弱化背景块（按钮、徽标） */
  muted: string
  /** 弱化文字色 */
  mutedForeground: string
  /** 品牌大象 Logo (/logo111.png) 随皮肤主色联动的 CSS filter */
  logoFilter: string
  /** AI 小象机器人 (/logo222.png) 滤镜，缺省时复用 logoFilter */
  mascotFilter?: string
}

export interface Skin {
  id: string
  /** 工具栏里显示的名字 */
  name: string
  /** 选项卡片副标题 */
  tagline: string
  tokens: SkinTokens
}

export const SKINS: Skin[] = [
  {
    id: 'slate-mint',
    name: '沉静薄荷',
    tagline: '冷色石板 + 柔薄荷（推荐）',
    tokens: {
      background: '#0E1216',
      sidebarBg: '#161B22',
      primary: '#5EEAD4',
      primaryRgb: '94 234 212',
      primaryHover: '#99F6E4',
      ring: '#5EEAD4',
      card: 'rgba(255, 255, 255, 0.045)',
      border: 'rgba(255, 255, 255, 0.07)',
      muted: 'rgba(255, 255, 255, 0.06)',
      mutedForeground: '#94A3B8',
      logoFilter: 'none',
    },
  },
  {
    id: 'sakura-pink',
    name: '落樱甜粉',
    tagline: '暮夜玫瑰 + 柔粉落樱，温柔治愈',
    tokens: {
      background: '#140E15',
      sidebarBg: '#1E1420',
      primary: '#F472B6',
      primaryRgb: '244 114 182',
      primaryHover: '#FBCFE8',
      ring: '#F472B6',
      card: 'rgba(255, 255, 255, 0.045)',
      border: 'rgba(244, 114, 182, 0.12)',
      muted: 'rgba(255, 255, 255, 0.06)',
      mutedForeground: '#BFA3C4',
      logoFilter: 'hue-rotate(160deg) saturate(0.85) brightness(0.98)',
    },
  },
  {
    id: 'peach-oolong',
    name: '蜜桃乌龙',
    tagline: '暖咖乌龙 + 蜜桃珊瑚，元气甜雅',
    tokens: {
      background: '#150F0F',
      sidebarBg: '#211717',
      primary: '#FB923C',
      primaryRgb: '251 146 60',
      primaryHover: '#FDBA74',
      ring: '#FB923C',
      card: 'rgba(255, 255, 255, 0.045)',
      border: 'rgba(251, 146, 60, 0.12)',
      muted: 'rgba(255, 255, 255, 0.06)',
      mutedForeground: '#C7AFA8',
      logoFilter: 'hue-rotate(-144deg) saturate(1.25) brightness(1.1)',
    },
  },
  {
    id: 'oxford-twilight',
    name: '牛津暮色',
    tagline: '牛津暗蓝 + 鸢尾紫蓝，学院雅致',
    tokens: {
      background: '#090D1A',
      sidebarBg: '#0F1528',
      primary: '#818CF8',
      primaryRgb: '129 140 248',
      primaryHover: '#A5B4FC',
      ring: '#818CF8',
      card: 'rgba(255, 255, 255, 0.045)',
      border: 'rgba(129, 140, 248, 0.14)',
      muted: 'rgba(255, 255, 255, 0.06)',
      mutedForeground: '#8E9BB5',
      logoFilter: 'hue-rotate(80deg) saturate(0.95) brightness(0.95)',
    },
  },
  {
    id: 'lavender-dusk',
    name: '芋泥星河',
    tagline: '暮夜紫调 + 柔雾薰衣草，梦幻安静',
    tokens: {
      background: '#120F1C',
      foreground: '#F4EFFA',
      sidebarBg: '#1B162A',
      primary: '#C9A7FF',
      primaryRgb: '201 167 255',
      primaryHover: '#DDC4FF',
      ring: '#C9A7FF',
      card: 'rgba(255, 255, 255, 0.045)',
      cardForeground: '#F4EFFA',
      border: 'rgba(201, 167, 255, 0.15)',
      muted: 'rgba(255, 255, 255, 0.06)',
      mutedForeground: '#B3A6C9',
      logoFilter: 'hue-rotate(98deg) saturate(0.72) brightness(1.12)',
      mascotFilter: 'hue-rotate(83deg) saturate(0.78) brightness(1)',
    },
  },
  {
    id: 'pale-mist',
    name: '淡雾青',
    tagline: '冷雾青底 + 通透白玻璃 + 墨青主色（推荐浅色）',
    tokens: {
      background: '#EAF1EF',
      foreground: '#182624',
      sidebarBg: '#F4F8F7',
      primary: '#0F7F73',
      primaryRgb: '15 127 115',
      primaryHover: '#0B665C',
      ring: '#0F7F73',
      card: 'rgba(255, 255, 255, 0.56)',
      cardForeground: '#182624',
      border: 'rgba(24, 52, 48, 0.11)',
      muted: 'rgba(24, 52, 48, 0.06)',
      mutedForeground: '#667C78',
      logoFilter: 'hue-rotate(6deg) saturate(0.95) brightness(0.76)',
      mascotFilter: 'hue-rotate(6deg) saturate(0.95) brightness(0.95)',
    },
  },
  {
    id: 'avocado-cream',
    name: '酪梨青灰',
    tagline: '豆汁淡黄 + 牛油果绿 + 雅致青灰，潮流高级浅色',
    tokens: {
      background: '#F9FBE6',
      foreground: '#242B23',
      sidebarBg: '#EEF3D2',
      primary: '#7FA921',
      primaryRgb: '127 169 33',
      primaryHover: '#6C9219',
      ring: '#7FA921',
      card: 'rgba(255, 255, 255, 0.90)',
      cardForeground: '#242B23',
      border: 'rgba(110, 118, 108, 0.20)',
      muted: 'rgba(110, 118, 108, 0.08)',
      mutedForeground: '#6E766C',
      logoFilter: 'hue-rotate(-80deg) saturate(0.95) brightness(0.95)',
    },
  },
  {
    id: 'berry-cream',
    name: '莓果奶霜',
    tagline: '奶油粉底 + 莓果玫瑰，温柔不腻',
    tokens: {
      background: '#FBF3F5',
      foreground: '#2C1D24',
      sidebarBg: '#F5E7EC',
      primary: '#AF4D6E',
      primaryRgb: '175 77 110',
      primaryHover: '#9E4160',
      ring: '#AF4D6E',
      card: 'rgba(255, 255, 255, 0.72)',
      cardForeground: '#2C1D24',
      border: 'rgba(175, 77, 110, 0.16)',
      muted: 'rgba(175, 77, 110, 0.07)',
      mutedForeground: '#8A6773',
      logoFilter: 'hue-rotate(175deg) saturate(0.82) brightness(0.82)',
      mascotFilter: 'hue-rotate(165deg) saturate(0.78) brightness(0.95)',
    },
  },
]

export const DEFAULT_SKIN_ID = 'slate-mint'

export function getSkin(id: string | undefined | null): Skin {
  return SKINS.find((s) => s.id === id) ?? SKINS[0]
}

/** 把一份 token 写进 documentElement 的 inline style 上，立即生效 */
export function applySkinTokens(tokens: SkinTokens) {
  const root = document.documentElement
  root.style.setProperty('--background', tokens.background)
  root.style.setProperty('--foreground', tokens.foreground ?? '#F3F4F6')
  root.style.setProperty('--sidebar-bg', tokens.sidebarBg)
  root.style.setProperty('--primary', tokens.primary)
  root.style.setProperty('--primary-rgb', tokens.primaryRgb)
  root.style.setProperty('--primary-hover', tokens.primaryHover)
  root.style.setProperty('--ring', tokens.ring)
  root.style.setProperty('--card', tokens.card)
  root.style.setProperty('--card-foreground', tokens.cardForeground ?? '#FFFFFF')
  root.style.setProperty('--border', tokens.border)
  root.style.setProperty('--muted', tokens.muted)
  root.style.setProperty('--muted-foreground', tokens.mutedForeground)
  root.style.setProperty('--logo-filter', tokens.logoFilter)
  root.style.setProperty('--mascot-filter', tokens.mascotFilter ?? tokens.logoFilter)
}
