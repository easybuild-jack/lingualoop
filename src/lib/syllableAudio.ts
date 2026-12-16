/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import type { WordItem } from '@/types'

export type SyllableAccent = 'us' | 'uk'

/**
 * 常用示例词的语音音节 IPA 兜底映射（与 KNOWN_SYLLABLE_OVERRIDES 一一对应）。
 * 在静态词库全量批处理完成前，确保核心词立即可用；批处理完成后由词库 JSON 直接提供。
 */
export const KNOWN_SYLLABLE_PHONES: Record<string, { us: string[]; uk: string[] }> = {
  discover: { us: ['dɪ', 'ˈskʌ', 'vər'], uk: ['dɪ', 'ˈskʌ', 'və'] },
  orange: { us: ['ˈɔː', 'rɪndʒ'], uk: ['ˈɒ', 'rɪndʒ'] },
  beautiful: { us: ['ˈbjuː', 'tɪ', 'fəl'], uk: ['ˈbjuː', 'tɪ', 'fəl'] },
  computer: { us: ['kəm', 'ˈpjuː', 'tər'], uk: ['kəm', 'ˈpjuː', 'tə'] },
  education: { us: ['ˌe', 'dʒu', 'ˈkeɪ', 'ʃən'], uk: ['ˌe', 'dʒu', 'ˈkeɪ', 'ʃən'] },
  developer: { us: ['dɪ', 'ˈve', 'lə', 'pər'], uk: ['dɪ', 'ˈve', 'lə', 'pə'] },
  important: { us: ['ɪm', 'ˈpɔːr', 'tənt'], uk: ['ɪm', 'ˈpɔː', 'tənt'] },
  understand: { us: ['ˌʌn', 'dər', 'ˈstænd'], uk: ['ˌʌn', 'də', 'ˈstænd'] },
  information: { us: ['ˌɪn', 'fər', 'ˈmeɪ', 'ʃən'], uk: ['ˌɪn', 'fə', 'ˈmeɪ', 'ʃən'] },
  vocabulary: { us: ['voʊ', 'ˈkæ', 'bjə', 'le', 'ri'], uk: ['vəʊ', 'ˈkæ', 'bjʊ', 'lə', 'ri'] },
}

/**
 * 规范化单个音节的 IPA，用于音频去重缓存和 Azure SSML 合成：
 * - 去掉首尾斜杠、空格、重音符号 ˈ ˌ '
 * - 处理可选卷舌 (r)：美音保留 r，英音去掉
 * - 统一常见 IPA 异体字符（如 g -> ɡ）
 */
export function normalizeSyllableIpa(rawIpa: string, accent: SyllableAccent): string {
  let s = rawIpa
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[ˈˌ'\s.·•-]/g, '')
    .replace(/g/g, 'ɡ')
    .replace(/:/g, 'ː')

  if (accent === 'uk') {
    s = s.replace(/\(r\)/gi, '')
  } else {
    s = s.replace(/\(r\)/gi, 'r')
  }

  return s.trim()
}

/**
 * 判断音节 IPA 是否包含主重音符号 ˈ
 */
export function isPrimaryStressedIpa(rawIpa?: string): boolean {
  return Boolean(rawIpa && rawIpa.includes('ˈ'))
}

/**
 * 纯同步双 32 位 FNV-1a 哈希（输出 16 位小写十六进制 ASCII）。
 * 前后端共用，不依赖 Node crypto，用于把任意 IPA 音节稳定映射为安全的文件名。
 */
export function hashSyllableIpa(normalizedIpa: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x84222325
  for (let i = 0; i < normalizedIpa.length; i++) {
    const code = normalizedIpa.charCodeAt(i)
    h1 ^= code & 0xff
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= (code >>> 8) ^ (code & 0xff)
    h2 = Math.imul(h2, 0x01000193)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

/**
 * 合法的单个英语音节 IPA 白名单正则（规范化后长度 1~16）：
 * 仅允许标准英语 IPA 音素符号，拦截中文、数字、空格、标点、长句或恶意注入字符。
 */
export const VALID_SYLLABLE_IPA_REGEX = /^[a-zæðŋɑɒɔəɚɛɜɝɡɪɫɹɾʃʊʌʒθʔː̩̬ᵻᵊ]{1,16}$/

/** 合法的音节拼写文本正则（仅纯英文字母 1~16 位） */
export const VALID_SYLLABLE_TEXT_REGEX = /^[a-zA-Z]{1,16}$/

/** 校验规范化后的音节 IPA 是否合法 */
export function isValidSyllableIpa(normalizedIpa: string): boolean {
  return VALID_SYLLABLE_IPA_REGEX.test(normalizedIpa)
}

/** 静态音节音频 URL（优先支持环境变量配置 OSS/CDN 基础路径，否则走本地 public/sounds/syllables） */
export function getStaticSyllableAudioUrl(rawIpa: string, accent: SyllableAccent): string | null {
  const normalized = normalizeSyllableIpa(rawIpa, accent)
  if (!isValidSyllableIpa(normalized)) return null
  const hash = hashSyllableIpa(normalized)
  const base = (process.env.NEXT_PUBLIC_SYLLABLE_AUDIO_BASE_URL || '/sounds/syllables').replace(/\/+$/, '')
  return `${base}/${accent}/${hash}.mp3`
}

/** 服务端按需合成并缓存的音节音频 URL */
export function getDynamicSyllableAudioUrl(
  rawIpa: string,
  accent: SyllableAccent,
  text?: string
): string | null {
  const normalized = normalizeSyllableIpa(rawIpa, accent)
  if (!isValidSyllableIpa(normalized)) return null
  const params = new URLSearchParams({
    ipa: normalized,
    accent,
  })
  const cleanText = text?.trim().toLowerCase() || ''
  if (VALID_SYLLABLE_TEXT_REGEX.test(cleanText)) {
    params.set('text', cleanText)
  }
  return `/api/tts/syllable?${params.toString()}`
}

/**
 * 解析单词每个音节对应的 IPA 数组（长度必须与 syllables 严格相等才返回，否则返回 null）。
 */
export function resolveSyllablePhones(
  word: WordItem,
  accent: SyllableAccent,
  syllables: string[]
): string[] | null {
  if (syllables.length < 2) return null

  const preferred = accent === 'uk' ? word.syllablePhonesUk : word.syllablePhonesUs
  const fallback = accent === 'uk' ? word.syllablePhonesUs : word.syllablePhonesUk

  if (Array.isArray(preferred) && preferred.length === syllables.length && preferred.every((p) => Boolean(p?.trim()))) {
    return preferred
  }
  if (Array.isArray(fallback) && fallback.length === syllables.length && fallback.every((p) => Boolean(p?.trim()))) {
    return fallback
  }

  const clean = word.name.trim().toLowerCase()
  const preset = KNOWN_SYLLABLE_PHONES[clean]
  if (preset) {
    const list = accent === 'uk' ? preset.uk : preset.us
    if (list.length === syllables.length) {
      return list
    }
  }

  return null
}

