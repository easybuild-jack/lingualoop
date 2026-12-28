/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import { IPA_SYMBOLS_DATA, type IpaCategory } from '@/resources/phoneticsData'
import { IPA_KEYBOARD_GROUPS } from '@/lib/dictationValidator'

export type PhoneticPracticeCategory = 'all' | IpaCategory

export type PhoneticRoundSize = 10 | 15 | 20 | 0 // 0 表示练习当前分类全部示例词

export interface PhoneticPracticeCategoryOption {
  value: PhoneticPracticeCategory
  label: string
}

export const PHONETIC_PRACTICE_CATEGORIES: PhoneticPracticeCategoryOption[] = [
  { value: 'all', label: '全部音标' },
  { value: 'monophthong', label: '单元音' },
  { value: 'diphthong', label: '双元音' },
  { value: 'plosive', label: '爆破音' },
  { value: 'fricative', label: '摩擦音' },
  { value: 'affricate', label: '破擦音' },
  { value: 'nasal_liquid', label: '鼻辅通音' },
]

export const PHONETIC_ROUND_SIZE_OPTIONS: { value: PhoneticRoundSize; label: string }[] = [
  { value: 10, label: '每轮 10 词' },
  { value: 15, label: '每轮 15 词' },
  { value: 20, label: '每轮 20 词' },
  { value: 0, label: '本类全部' },
]

export interface PhoneticPracticeItem {
  id: string
  word: string
  phonetic: string
  meaning: string
  symbol: string
  symbolName: string
  category: IpaCategory
  categoryLabel: string
  highlight: string
}

/**
 * 获取指定分类下的去重音标练习示例词池。
 * - `all`：汇总全部 48 个音标的示例词（不分类），按单词去重
 * - 指定分类：仅抽取该分类下音标的示例词，按单词去重
 */
export function getPhoneticPracticePool(
  category: PhoneticPracticeCategory,
  symbolIds?: readonly string[]
): PhoneticPracticeItem[] {
  const seen = new Set<string>()
  const pool: PhoneticPracticeItem[] = []
  const selectedSet = symbolIds && symbolIds.length > 0 ? new Set(symbolIds) : null

  for (const symItem of IPA_SYMBOLS_DATA) {
    if (category !== 'all' && symItem.category !== category) continue
    if (selectedSet && !selectedSet.has(symItem.id)) continue
    for (const w of symItem.words) {
      const key = w.word.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      pool.push({
        id: `${symItem.id}_${key}`,
        word: w.word,
        phonetic: w.phonetic,
        meaning: w.meaning,
        symbol: symItem.symbol,
        symbolName: symItem.name,
        category: symItem.category,
        categoryLabel: symItem.categoryLabel,
        highlight: w.highlight,
      })
    }
  }

  return pool
}

/**
 * Fisher-Yates 洗牌并抽取一轮随机音标练习词。
 * @param count 0 表示抽取该分类下全部词（随机顺序）
 */
export function drawPhoneticPracticeRound(
  category: PhoneticPracticeCategory,
  count: PhoneticRoundSize,
  symbolIds?: readonly string[]
): PhoneticPracticeItem[] {
  const pool = [...getPhoneticPracticePool(category, symbolIds)]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  if (count <= 0 || count >= pool.length) return pool
  return pool.slice(0, count)
}

/** 按符号长度降序排列的多字符音标列表，用于退格时整符号删除（如 eɪ、tʃ、iː） */
const MULTI_CHAR_IPA_SYMBOLS = Array.from(
  new Set(
    IPA_KEYBOARD_GROUPS.flatMap((g) => g.symbols).filter((s) => s.length > 1)
  )
).sort((a, b) => b.length - a.length)

/** 退格删除最后一个音标符号（支持双元音、长元音、破擦音整块删除） */
export function removeLastPhoneticSymbol(input: string): string {
  if (!input) return ''
  for (const sym of MULTI_CHAR_IPA_SYMBOLS) {
    if (input.endsWith(sym)) {
      return input.slice(0, -sym.length)
    }
  }
  return input.slice(0, -1)
}

