/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import type { WordItem } from '@/types'

export interface PhoneticEntry {
  /** 只有两个口音确实不同时才带标签；相同时标上「美/英」等于告诉用户这词有区别，是假信息 */
  label?: '美' | '英'
  text: string
}

/**
 * 取要展示的音标：两个口音不同就并列给出并标注，相同或只有一个时只给一条。
 *
 * 词库里很多词两边是同一个串——基础词库的源表每个词只有一个音标（被同时写进了
 * usphone 和 ukphone），CET4 里也有 'kænsl 这种两边照抄的。
 * 无条件并排会得到两条一模一样的音标，既占地方又误导。
 */
export function listPhonetics(word: WordItem): PhoneticEntry[] {
  const us = word.phoneticUs?.trim()
  const uk = word.phoneticUk?.trim()

  if (us && uk && us !== uk) {
    return [
      { label: '美', text: us },
      { label: '英', text: uk },
    ]
  }

  const single = us || uk
  return single ? [{ text: single }] : []
}

/**
 * 按词性（pos）归并释义列表，并对重复词义去重。
 * 多本内置词库聚合后，同一个词常出现多条同词性释义（如多条 `n. 努力…`），
 * 归并后同一词性只保留一行、同一中文义项只保留一次。
 */
export function mergePosList(posList?: WordItem['posList']): WordItem['posList'] {
  if (!posList || posList.length === 0) return []
  const order: WordItem['posList'][number]['pos'][] = []
  const map = new Map<WordItem['posList'][number]['pos'], string[]>()
  const seenMap = new Map<WordItem['posList'][number]['pos'], Set<string>>()

  for (const entry of posList) {
    if (!entry) continue
    const pos = entry.pos || 'other'
    let list = map.get(pos)
    let seen = seenMap.get(pos)
    if (!list || !seen) {
      list = []
      seen = new Set<string>()
      map.set(pos, list)
      seenMap.set(pos, seen)
      order.push(pos)
    }

    for (const rawMean of entry.means || []) {
      const parts = rawMean
        .split(/[；;、，,]/)
        .map((s) => s.trim())
        .filter(Boolean)
      for (const part of parts) {
        if (part === '核心词义' || part === '暂无释义') continue
        if (!seen.has(part)) {
          seen.add(part)
          list.push(part)
        }
      }
    }
  }

  const merged = order
    .map((pos) => ({ pos, means: map.get(pos) || [] }))
    .filter((item) => item.means.length > 0)

  return merged.length > 0 ? merged : posList
}

/** 把词性与释义拼成一行展示文本，例如 "v. 发现； 发掘  n. 发现" */
export function formatMeaningText(word: WordItem): string {
  const merged = mergePosList(word.posList)
  return merged.map((p) => `${p.pos !== 'other' ? `${p.pos} ` : ''}${p.means.join('； ')}`).join('  ')
}
