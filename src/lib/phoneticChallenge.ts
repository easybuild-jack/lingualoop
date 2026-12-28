/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import { IPA_SYMBOLS_DATA, type IpaSymbolItem } from '@/resources/phoneticsData'
import { PHONICS_COMBOS_DATA } from '@/resources/phonicsComboData'
import { dictionaryLoader } from '@/core/dictionaryLoader'
import type { PhoneticPracticeCategory } from '@/lib/phoneticPractice'

/** 按类别随机抽取要练习的音标序列（可选限定具体音标 ID 集合） */
export function drawPhoneticSymbolsRound(
  category: PhoneticPracticeCategory,
  symbolIds?: readonly string[]
): IpaSymbolItem[] {
  const selectedSet = symbolIds && symbolIds.length > 0 ? new Set(symbolIds) : null
  const pool = IPA_SYMBOLS_DATA.filter((item) => {
    if (category !== 'all' && item.category !== category) return false
    if (selectedSet && !selectedSet.has(item.id)) return false
    return true
  })

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

/** 不可拆分的双字符音素（长元音、双元音、真破擦音 tʃ / dʒ），按长度降序排列 */
const ATOMIC_MULTI_PHONEMES = [
  'iː',
  'uː',
  'ɔː',
  'ɑː',
  'ɜː',
  'eɪ',
  'aɪ',
  'ɔɪ',
  'aʊ',
  'əʊ',
  'ɪə',
  'eə',
  'ʊə',
  'tʃ',
  'dʒ',
]

/** 辅音丛破擦音（在严格 IPA 里由两个相邻音素构成） */
const CLUSTER_AFFRICATES: Record<string, [string, string]> = {
  tr: ['t', 'r'],
  dr: ['d', 'r'],
  ts: ['t', 's'],
  dz: ['d', 'z'],
}

function preprocessPhoneticString(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[ˈˌ'\[\]\s]/g, '')
    .replace(/:/g, 'ː')
    .replace(/ɡ/g, 'g')
    .replace(/ɹ/g, 'r')
    .replace(/ɫ/g, 'l')
    .replace(/ɛ/g, 'e')
    .replace(/oʊ/g, 'əʊ')
    .replace(/ou/g, 'əʊ')
    .replace(/ɝ/g, 'ɜːr')
    .replace(/ɚ/g, 'ər')
    .replace(/eə/g, 'eə')
    .replace(/ɛə/g, 'eə')
}

function tokenizeSingleVariant(cleaned: string): string[] {
  const tokens: string[] = []
  let i = 0
  while (i < cleaned.length) {
    let matched = false
    for (const sym of ATOMIC_MULTI_PHONEMES) {
      if (cleaned.startsWith(sym, i)) {
        tokens.push(sym)
        i += sym.length
        matched = true
        break
      }
    }
    if (!matched) {
      const ch = cleaned[i]
      if (ch !== '(' && ch !== ')' && ch !== ';' && ch !== '/') {
        tokens.push(ch)
      }
      i += 1
    }
  }
  return tokens
}

/**
 * 将一段音标字符串按最长音素优先切分为音素序列数组（支持斜杠/分号多读音与括号可选音素展开）。
 */
export function tokenizePhoneticVariants(raw?: string): string[][] {
  if (!raw) return []
  const segments = raw
    .split(/[;/]/)
    .map((s) => s.trim())
    .filter(Boolean)

  const variants: string[][] = []
  for (const seg of segments) {
    const withOpt = preprocessPhoneticString(seg.replace(/[()]/g, ''))
    if (withOpt) variants.push(tokenizeSingleVariant(withOpt))
    if (/\([^)]*\)/.test(seg)) {
      const withoutOpt = preprocessPhoneticString(seg.replace(/\([^)]*\)/g, ''))
      if (withoutOpt) variants.push(tokenizeSingleVariant(withoutOpt))
    }
  }
  return variants
}

function normalizeTargetSymbol(symbol: string): string {
  return symbol.replace(/ɡ/g, 'g').replace(/:/g, 'ː').trim()
}

/**
 * 严格按音素判断某段音标是否包含目标音标（绝不误将 /eɪ/ 判成 /e/，也不将 /tʃ/ 判成 /t/）。
 * @param allowUsShortO 当仅有美音、缺失英音时，允许将短 /ɑ/ 兼容为英音 /ɒ/（避免把英音明确的 /ɑː/ 词如 car 误判为 /ɒ/）
 */
export function phoneticContainsSymbol(
  phoneticRaw: string | undefined,
  targetSymbol: string,
  options?: { allowUsShortO?: boolean }
): boolean {
  if (!phoneticRaw) return false
  const target = normalizeTargetSymbol(targetSymbol)
  const variants = tokenizePhoneticVariants(phoneticRaw)
  const cluster = CLUSTER_AFFRICATES[target]

  for (const tokens of variants) {
    if (cluster) {
      const [first, second] = cluster
      for (let i = 0; i < tokens.length - 1; i++) {
        if (tokens[i] === first && tokens[i + 1] === second) return true
      }
      continue
    }

    if (tokens.includes(target)) return true

    // 英美音常见对应宽容：
    // 1. 美音词典常把 /ɪə/ /eə/ /ʊə/ 标成 /ɪr/ /er/ /ʊr/
    if (target === 'ɪə') {
      for (let i = 0; i < tokens.length - 1; i++) {
        if ((tokens[i] === 'ɪ' || tokens[i] === 'i') && tokens[i + 1] === 'r') return true
      }
    } else if (target === 'eə') {
      for (let i = 0; i < tokens.length - 1; i++) {
        if (tokens[i] === 'e' && tokens[i + 1] === 'r') return true
      }
    } else if (target === 'ʊə') {
      for (let i = 0; i < tokens.length - 1; i++) {
        if (tokens[i] === 'ʊ' && tokens[i + 1] === 'r') return true
      }
    } else if (target === 'ɜː') {
      if (tokens.includes('ɜ')) return true
    } else if (target === 'ɔː') {
      if (tokens.includes('ɔ')) return true
    } else if (target === 'ɑː') {
      if (tokens.includes('ɑ')) return true
    } else if (target === 'ɒ' && options?.allowUsShortO) {
      // 仅在缺失英音时允许美音 /ɑ/ 兼容英音 /ɒ/
      if (tokens.includes('ɑ')) return true
    }
  }

  return false
}

export interface WordPhoneticLookupResult {
  found: boolean
  word: string
  phoneticUk?: string
  phoneticUs?: string
  meaning?: string
  /** 若命中内置音标示例词，记录其官方归属音标集合 */
  builtinSymbolIds?: string[]
}

/** 预建内置示例词（48 音标 + 字母组合拼读）的快速索引 */
let builtinWordMap: Map<string, { phonetic: string; meaning: string; symbolIds: Set<string> }> | null = null

function getBuiltinWordMap() {
  if (builtinWordMap) return builtinWordMap
  builtinWordMap = new Map()

  for (const sym of IPA_SYMBOLS_DATA) {
    for (const w of sym.words) {
      const key = w.word.toLowerCase()
      const existing = builtinWordMap.get(key)
      if (!existing) {
        builtinWordMap.set(key, {
          phonetic: w.phonetic,
          meaning: w.meaning,
          symbolIds: new Set([sym.id]),
        })
      } else {
        existing.symbolIds.add(sym.id)
      }
    }
  }

  for (const combo of PHONICS_COMBOS_DATA) {
    for (const ex of combo.examples) {
      const key = ex.word.toLowerCase()
      if (!builtinWordMap.has(key) && ex.phonetic) {
        builtinWordMap.set(key, {
          phonetic: ex.phonetic,
          meaning: ex.meaning,
          symbolIds: new Set(),
        })
      }
    }
  }

  return builtinWordMap
}

const onlineLookupCache = new Map<string, WordPhoneticLookupResult>()

/**
 * 三级查词链路：
 * 1. 内置音标/拼读示例词表
 * 2. 本地 5 大内置词库去重索引（dictionaryLoader）
 * 3. 在线词典 dictionaryapi.dev 兜底（带会话缓存）
 */
export async function lookupWordForChallenge(rawWord: string): Promise<WordPhoneticLookupResult> {
  const clean = rawWord.trim().toLowerCase()
  if (!clean || !/^[a-z]+(?:[-'][a-z]+)*$/.test(clean)) {
    return { found: false, word: clean }
  }

  const builtin = getBuiltinWordMap().get(clean)
  const local = dictionaryLoader.getLocalLexiconEntrySync(clean)

  if (builtin || local) {
    return {
      found: true,
      word: clean,
      phoneticUk: local?.ukphone || builtin?.phonetic,
      phoneticUs: local?.usphone || builtin?.phonetic,
      meaning: local?.trans?.[0] || builtin?.meaning,
      builtinSymbolIds: builtin ? Array.from(builtin.symbolIds) : undefined,
    }
  }

  const cached = onlineLookupCache.get(clean)
  if (cached) return cached

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`,
      { signal: controller.signal }
    ).finally(() => clearTimeout(timer))

    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data) && data[0]) {
        const entry = data[0] as {
          phonetic?: string
          phonetics?: { text?: string; audio?: string }[]
          meanings?: { definitions?: { definition?: string }[] }[]
        }
        let uk = ''
        let us = ''
        let fallback = entry.phonetic || ''
        if (Array.isArray(entry.phonetics)) {
          for (const p of entry.phonetics) {
            if (!p?.text) continue
            if (!fallback) fallback = p.text
            if (p.audio?.includes('-uk')) uk = p.text
            else if (p.audio?.includes('-us')) us = p.text
          }
        }
        const phoneticUk = uk || fallback || us
        const phoneticUs = us || fallback || uk
        const meaning = entry.meanings?.[0]?.definitions?.[0]?.definition
        const result: WordPhoneticLookupResult = {
          found: Boolean(phoneticUk || phoneticUs),
          word: clean,
          phoneticUk: phoneticUk || undefined,
          phoneticUs: phoneticUs || undefined,
          meaning,
        }
        onlineLookupCache.set(clean, result)
        return result
      }
    }

    // 仅在词典明确返回 404 时缓存未找到结果，避免把临时网络故障误缓存
    if (res.status === 404) {
      const notFound: WordPhoneticLookupResult = { found: false, word: clean }
      onlineLookupCache.set(clean, notFound)
      return notFound
    }
  } catch {
    // 离线或超时时优雅降级且不写入失败缓存
  }

  return { found: false, word: clean }
}

/** 跳过同根变体检查的音标（这些音标本身常靠复数/过去式体现） */
const STEM_CHECK_EXEMPT_SYMBOLS = new Set(['s', 'z', 'ts', 'dz', 't', 'd', 'ɪ'])

/**
 * 简单词形变体防刷分：若已输入 cat，再输入 cats/cated/cating 时返回冲突原词。
 */
export function findSimpleStemDuplicate(
  candidate: string,
  existingWords: string[],
  targetSymbol: string
): string | null {
  if (STEM_CHECK_EXEMPT_SYMBOLS.has(targetSymbol)) return null
  const w = candidate.trim().toLowerCase()
  if (w.length < 3) return null

  const stripSimpleSuffix = (word: string): string => {
    if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y'
    if (word.endsWith('es') && word.length > 4) return word.slice(0, -2)
    if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) return word.slice(0, -1)
    if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2)
    if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3)
    return word
  }

  const stemW = stripSimpleSuffix(w)
  for (const prev of existingWords) {
    const p = prev.toLowerCase()
    if (p === w) return prev
    if (stemW.length >= 3 && stripSimpleSuffix(p) === stemW) {
      return prev
    }
  }
  return null
}

/**
 * 检测正确单词匹配到了该音标的哪一种常见拼写：
 * 1. 若命中该音标内置代表词，优先使用官方标注的 highlight（如 pretty -> e）；
 * 2. 否则按拼写长度降序匹配，并优先归属尚未被其他词覆盖的拼写种类。
 */
export function detectMatchedSpelling(
  word: string,
  symbolItem: IpaSymbolItem,
  alreadyCovered?: Set<string>
): string | undefined {
  const lower = word.toLowerCase()
  const builtinEntry = symbolItem.words.find((w) => w.word.toLowerCase() === lower)
  if (builtinEntry && symbolItem.commonSpellings.includes(builtinEntry.highlight)) {
    return builtinEntry.highlight
  }

  const sorted = [...symbolItem.commonSpellings].sort((a, b) => b.length - a.length)
  const candidates = sorted.filter((sp) => lower.includes(sp.toLowerCase()))
  if (candidates.length === 0) return undefined

  if (alreadyCovered) {
    const uncovered = candidates.find((sp) => !alreadyCovered.has(sp))
    if (uncovered) return uncovered
  }
  return candidates[0]
}

export interface EvaluatedWordEntry {
  word: string
  status: 'correct' | 'wrong_sound' | 'not_found'
  phoneticDisplay?: string
  meaning?: string
  matchedSpelling?: string
}

export interface PhoneticChallengeEvaluation {
  entries: EvaluatedWordEntry[]
  correctCount: number
  errorCount: number
  isAllCorrect: boolean
  coveredSpellings: string[]
  totalSpellings: number
  isFullSpellingCoverage: boolean
  baseScore: number
  allCorrectBonus: number
  diversityBonus: number
  fullSpellingBonus: number
  errorPenalty: number
  totalScore: number
}

export const MIN_WRITE_WORDS = 3

/**
 * 校验用户为目标音标写出的所有单词并计算不封顶积分。
 */
export async function evaluatePhoneticWriteChallenge(
  words: string[],
  symbolItem: IpaSymbolItem
): Promise<PhoneticChallengeEvaluation> {
  await dictionaryLoader.ensureLexiconIndex()

  const lookups = await Promise.all(words.map((w) => lookupWordForChallenge(w)))
  const entries: EvaluatedWordEntry[] = []
  const coveredSet = new Set<string>()
  let correctCount = 0
  let errorCount = 0

  for (const res of lookups) {
    if (!res.found) {
      entries.push({
        word: res.word,
        status: 'not_found',
      })
      errorCount += 1
      continue
    }

    const isBuiltinMatch = Boolean(res.builtinSymbolIds?.includes(symbolItem.id))
    const ukMatch = phoneticContainsSymbol(res.phoneticUk, symbolItem.symbol)
    const usMatch = phoneticContainsSymbol(res.phoneticUs, symbolItem.symbol, {
      allowUsShortO: !res.phoneticUk,
    })
    const isCorrect = isBuiltinMatch || ukMatch || usMatch

    const phoneticDisplay = res.phoneticUk || res.phoneticUs

    if (isCorrect) {
      const matchedSpelling = detectMatchedSpelling(res.word, symbolItem, coveredSet)
      if (matchedSpelling) coveredSet.add(matchedSpelling)
      entries.push({
        word: res.word,
        status: 'correct',
        phoneticDisplay,
        meaning: res.meaning,
        matchedSpelling,
      })
      correctCount += 1
    } else {
      entries.push({
        word: res.word,
        status: 'wrong_sound',
        phoneticDisplay,
        meaning: res.meaning,
      })
      errorCount += 1
    }
  }

  const isAllCorrect = errorCount === 0 && correctCount >= MIN_WRITE_WORDS
  const coveredSpellings = symbolItem.commonSpellings.filter((sp) => coveredSet.has(sp))
  const totalSpellings = symbolItem.commonSpellings.length
  const isFullSpellingCoverage = totalSpellings >= 2 && coveredSpellings.length === totalSpellings

  const baseScore = correctCount * 20
  const allCorrectBonus = isAllCorrect ? (correctCount - 2) * 15 : 0
  const diversityBonus = totalSpellings >= 2 && coveredSpellings.length >= 2 ? (coveredSpellings.length - 1) * 15 : 0
  const fullSpellingBonus = isFullSpellingCoverage ? 20 : 0
  const errorPenalty = errorCount * 15

  const totalScore = Math.max(
    0,
    baseScore + allCorrectBonus + diversityBonus + fullSpellingBonus - errorPenalty
  )

  return {
    entries,
    correctCount,
    errorCount,
    isAllCorrect,
    coveredSpellings,
    totalSpellings,
    isFullSpellingCoverage,
    baseScore,
    allCorrectBonus,
    diversityBonus,
    fullSpellingBonus,
    errorPenalty,
    totalScore,
  }
}
