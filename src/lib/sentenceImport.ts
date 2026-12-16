/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import type {
  SentenceKeywordItem,
  SentencePronunciation,
  SentenceTokenGrammar,
  TranslationSentenceItem,
} from '@/types'
import {
  extractAutoKeywords,
  parseCustomSentenceText,
  parseSentenceIntoWords,
} from '@/lib/sentenceParser'
import { callAiChatCompletion, type AiChatMessage, type AiClientConfig } from '@/lib/aiClient'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'

export interface SentenceImportMeta {
  id?: string
  name?: string
  description?: string
  scenario?: string
  category?: string
}

export interface SentenceCompleteness {
  keywords: boolean
  grammar: boolean
}

export interface ParsedSentenceImportResult {
  format: 'json' | 'text'
  sentences: TranslationSentenceItem[]
  /** 与 sentences 一一对应：记录每句的 keywords 与 grammar 是否已完整 */
  completeness: SentenceCompleteness[]
  completeCount: number
  incompleteCount: number
  meta?: SentenceImportMeta
  error?: string
}

export interface EnrichSentencesResult {
  sentences: TranslationSentenceItem[]
  enrichedCount: number
  skippedReason?: 'already-complete' | 'ai-not-configured'
  failedCount: number
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function nonEmptyString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : ''
}

function normalizeKeywordItem(raw: unknown, idx: number): SentenceKeywordItem | null {
  if (!isRecord(raw)) return null
  const word = nonEmptyString(raw.word)
  if (!word) return null
  const meaningZh = nonEmptyString(raw.meaningZh) || word
  const kind = raw.kind === 'phrase' || raw.kind === 'word' ? raw.kind : undefined
  return {
    id: nonEmptyString(raw.id) || `k-${idx + 1}-${word.toLowerCase()}`,
    word,
    meaningZh,
    ...(nonEmptyString(raw.pos) ? { pos: nonEmptyString(raw.pos) } : {}),
    ...(nonEmptyString(raw.explanation) ? { explanation: nonEmptyString(raw.explanation) } : {}),
    ...(kind ? { kind } : {}),
  }
}

function normalizeTokenGrammar(raw: unknown): SentenceTokenGrammar | null {
  if (!isRecord(raw)) return null
  const text = nonEmptyString(raw.text)
  const cleanText = nonEmptyString(raw.cleanText) || text.replace(/^[^\w']+|[^\w']+$/g, '')
  if (!text && !cleanText) return null
  return {
    text: text || cleanText,
    cleanText: cleanText || text,
    ...(nonEmptyString(raw.roleZh) ? { roleZh: nonEmptyString(raw.roleZh) } : {}),
    ...(nonEmptyString(raw.roleCode) ? { roleCode: nonEmptyString(raw.roleCode) } : {}),
    ...(nonEmptyString(raw.pos) ? { pos: nonEmptyString(raw.pos) } : {}),
    ...(nonEmptyString(raw.explanation) ? { explanation: nonEmptyString(raw.explanation) } : {}),
  }
}

function hasRealGrammar(grammar: TranslationSentenceItem['grammar']): boolean {
  if (!grammar) return false
  if (!nonEmptyString(grammar.patternZh) || !nonEmptyString(grammar.summary)) return false
  if (!Array.isArray(grammar.tokens) || grammar.tokens.length === 0) return false
  // 排除纯文本导入生成的占位标注（roleCode === 'Word' 且无词性/点拨）
  return grammar.tokens.some(
    (t) =>
      (t.roleCode && t.roleCode !== 'Word') ||
      Boolean(nonEmptyString(t.pos)) ||
      Boolean(nonEmptyString(t.explanation))
  )
}

function hasRealKeywords(keywords: unknown): boolean {
  // 显式提供 keywords 数组（包括 []，表示跳过热身直接练整句）即视为作者已标注
  if (!Array.isArray(keywords)) return false
  if (keywords.length === 0) return true
  return keywords.every((k) => {
    if (!isRecord(k)) return false
    const word = nonEmptyString(k.word)
    const meaning = nonEmptyString(k.meaningZh)
    return Boolean(word && meaning)
  })
}

function buildFallbackTokens(sentenceEn: string): SentenceTokenGrammar[] {
  return parseSentenceIntoWords(sentenceEn).map((w) => ({
    text: w.rawText,
    cleanText: w.cleanWord,
    roleZh: '词汇',
    roleCode: 'Word',
  }))
}

function parseJsonSentenceEntry(
  raw: unknown,
  idx: number,
  now: number
): { item: TranslationSentenceItem; status: SentenceCompleteness } | null {
  if (!isRecord(raw)) return null
  const sentenceEn = nonEmptyString(raw.sentenceEn) || nonEmptyString(raw.en)
  const sentenceZh = nonEmptyString(raw.sentenceZh) || nonEmptyString(raw.zh)
  if (!sentenceEn || !sentenceZh) return null

  const rawKeywordsProvided = Array.isArray(raw.keywords)
  const normalizedKeywords: SentenceKeywordItem[] | undefined = rawKeywordsProvided
    ? (raw.keywords as unknown[])
        .map((k, ki) => normalizeKeywordItem(k, ki))
        .filter((k): k is SentenceKeywordItem => k !== null)
    : undefined

  let parsedGrammar: TranslationSentenceItem['grammar'] | undefined
  if (isRecord(raw.grammar)) {
    const rawTokens = Array.isArray(raw.grammar.tokens)
      ? (raw.grammar.tokens as unknown[])
          .map(normalizeTokenGrammar)
          .filter((t): t is SentenceTokenGrammar => t !== null)
      : []
    const tokens = rawTokens.length > 0 ? rawTokens : buildFallbackTokens(sentenceEn)
    parsedGrammar = {
      patternZh: nonEmptyString(raw.grammar.patternZh) || '练习句型',
      patternCode: nonEmptyString(raw.grammar.patternCode) || 'Sentence',
      summary: nonEmptyString(raw.grammar.summary) || '',
      tokens,
    }
  }

  const keywordsComplete = hasRealKeywords(raw.keywords)
  const grammarComplete = hasRealGrammar(parsedGrammar)
  const status: SentenceCompleteness = {
    keywords: keywordsComplete,
    grammar: grammarComplete,
  }

  const finalGrammar = parsedGrammar ?? {
    patternZh: '练习句型',
    patternCode: 'Sentence',
    summary: '自定义导入句子，通关后可查看完整原文并磨练听音跟读。',
    tokens: buildFallbackTokens(sentenceEn),
  }
  if (!finalGrammar.summary) {
    finalGrammar.summary = '自定义导入句子，通关后可查看完整原文并磨练听音跟读。'
  }

  const finalKeywords = rawKeywordsProvided
    ? normalizedKeywords
    : extractAutoKeywords(sentenceEn, finalGrammar.tokens)

  const difficulty =
    raw.difficulty === 'easy' || raw.difficulty === 'medium' || raw.difficulty === 'hard'
      ? raw.difficulty
      : 'medium'

  let pronunciation: SentencePronunciation | null | undefined
  if (raw.pronunciation === null) {
    pronunciation = null
  } else if (isRecord(raw.pronunciation)) {
    pronunciation = {
      ...(nonEmptyString(raw.pronunciation.ipa) ? { ipa: nonEmptyString(raw.pronunciation.ipa) } : {}),
      ...(nonEmptyString(raw.pronunciation.audioUrl)
        ? { audioUrl: nonEmptyString(raw.pronunciation.audioUrl) }
        : {}),
      ...(nonEmptyString(raw.pronunciation.voice) ? { voice: nonEmptyString(raw.pronunciation.voice) } : {}),
    }
  }

  const item: TranslationSentenceItem = {
    id: nonEmptyString(raw.id) || `custom-sen-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    sentenceEn,
    sentenceZh,
    category: nonEmptyString(raw.category) || '自定义练习',
    difficulty,
    keywords: finalKeywords,
    grammar: finalGrammar,
    ...(pronunciation !== undefined ? { pronunciation } : {}),
    isCustom: true,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
  }

  return { item, status }
}

/**
 * 解析句库导入内容（同时兼容完整 JSON 句库、JSON 句子数组、以及传统纯文本/CSV）
 * @param jsonOnly 为 true 时仅接受 JSON（用于视频上传弹窗的配套句库文件）
 */
export function parseSentenceImportContent(
  rawContent: string,
  options?: { jsonOnly?: boolean }
): ParsedSentenceImportResult {
  const trimmed = rawContent.trim()
  if (!trimmed) {
    return {
      format: options?.jsonOnly ? 'json' : 'text',
      sentences: [],
      completeness: [],
      completeCount: 0,
      incompleteCount: 0,
    }
  }

  const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[')
  if (options?.jsonOnly || looksLikeJson) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      return {
        format: 'json',
        sentences: [],
        completeness: [],
        completeCount: 0,
        incompleteCount: 0,
        error: 'JSON 格式解析失败，请检查文件是否为合法的 JSON 内容',
      }
    }

    let rawList: unknown[] | null = null
    let meta: SentenceImportMeta | undefined

    if (Array.isArray(parsed)) {
      rawList = parsed
    } else if (isRecord(parsed) && Array.isArray(parsed.sentences)) {
      rawList = parsed.sentences
      meta = {
        ...(nonEmptyString(parsed.id) ? { id: nonEmptyString(parsed.id) } : {}),
        ...(nonEmptyString(parsed.name) ? { name: nonEmptyString(parsed.name) } : {}),
        ...(nonEmptyString(parsed.description) ? { description: nonEmptyString(parsed.description) } : {}),
        ...(nonEmptyString(parsed.scenario) ? { scenario: nonEmptyString(parsed.scenario) } : {}),
        ...(nonEmptyString(parsed.category) ? { category: nonEmptyString(parsed.category) } : {}),
      }
    } else {
      return {
        format: 'json',
        sentences: [],
        completeness: [],
        completeCount: 0,
        incompleteCount: 0,
        error: 'JSON 结构不符合要求：需为句子数组 [...] 或包含 sentences 数组的句库对象',
      }
    }

    const now = Date.now()
    const sentences: TranslationSentenceItem[] = []
    const completeness: SentenceCompleteness[] = []
    for (let i = 0; i < rawList.length; i++) {
      const entry = parseJsonSentenceEntry(rawList[i], i, now)
      if (entry) {
        sentences.push(entry.item)
        completeness.push(entry.status)
      }
    }

    if (sentences.length === 0) {
      return {
        format: 'json',
        sentences: [],
        completeness: [],
        completeCount: 0,
        incompleteCount: 0,
        meta,
        error: 'JSON 中未找到有效句子（每条需包含 sentenceEn 与 sentenceZh）',
      }
    }

    const completeCount = completeness.filter((s) => s.keywords && s.grammar).length
    return {
      format: 'json',
      sentences,
      completeness,
      completeCount,
      incompleteCount: sentences.length - completeCount,
      meta,
    }
  }

  // 非 JSON 且允许纯文本：走传统简略文本解析（全部标记为不完整，可供 AI 补全）
  const textItems = parseCustomSentenceText(trimmed)
  return {
    format: 'text',
    sentences: textItems,
    completeness: textItems.map(() => ({ keywords: false, grammar: false })),
    completeCount: 0,
    incompleteCount: textItems.length,
  }
}

function resolveFastEnrichConfig(config: AiClientConfig): AiClientConfig {
  let model = config.model?.trim() || 'deepseek-flash'
  const lowerModel = model.toLowerCase()
  const lowerEndpoint = (config.endpoint || '').toLowerCase()

  if (lowerModel.includes('reasoner') || lowerModel.includes('r1')) {
    if (lowerEndpoint.includes('siliconflow')) {
      model = 'deepseek-ai/DeepSeek-V3'
    } else if (lowerEndpoint.includes('deepseek')) {
      model = 'deepseek-flash'
    }
  }

  return {
    ...config,
    model,
    temperature: 0.2,
    maxTokens: 4096,
  }
}

const ENRICH_SYSTEM_PROMPT = `你是英语教学数据结构化专家。请为给定的英语句子数组补充核心热身词（keywords）与逐词语法拆解（grammar），严格只输出合法 JSON 数组，不要输出任何额外解释或 Markdown 文本。

输出格式为 JSON 数组，每项对应输入中的 index：
[
  {
    "index": 0,
    "keywords": [
      { "id": "k1", "word": "单词", "meaningZh": "简洁中文释义", "pos": "n./v./adj.", "explanation": "简短用法说明" }
    ],
    "grammar": {
      "patternZh": "句型中文（如 主谓宾 / 主系表 / 祈使句）",
      "patternCode": "句型公式（如 S + V + O）",
      "summary": "一句简明中文点拨该句语法要点",
      "tokens": [
        { "text": "原词含标点", "cleanText": "纯词不含标点", "roleZh": "主语/谓语/宾语/状语/定语/表语/介词/修饰成分", "roleCode": "S|V|O|Oi|Od|P|Adv|Attr|Comp|Link|Prep|Default", "pos": "n./v./adj./adv./prep./pron./art./conj.", "explanation": "该词在句中的作用" }
      ]
    }
  }
]

约束：
1. keywords 只挑选 1~3 个句中值得练习的单个英文单词（严禁含空格的短语），若句子极短无需热身则输出 []；
2. grammar.tokens 必须按顺序与输入给出的 tokens 列表一一对应，数量一致。`

function extractJsonArrayFromReply(reply: string): unknown {
  const cleaned = reply
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()
  const start = cleaned.indexOf('[')
  const end = cleaned.lastIndexOf(']')
  if (start !== -1 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1))
  }
  return JSON.parse(cleaned)
}

/**
 * 仅对不完整的句子调用 AI 补全 keywords 与 grammar。
 * - 若所有句子都已完整，直接返回不发任何 AI 请求；
 * - 若未配置 AI 或某批请求失败，自动保留原/本地兜底数据，绝不阻塞导入。
 */
export async function enrichIncompleteSentencesWithAi(
  sentences: TranslationSentenceItem[],
  completeness: SentenceCompleteness[],
  onProgress?: (progress: { done: number; total: number }) => void
): Promise<EnrichSentencesResult> {
  const incompleteIndices: number[] = []
  for (let i = 0; i < sentences.length; i++) {
    const status = completeness[i]
    if (!status || !status.keywords || !status.grammar) {
      incompleteIndices.push(i)
    }
  }

  if (incompleteIndices.length === 0) {
    return {
      sentences,
      enrichedCount: 0,
      skippedReason: 'already-complete',
      failedCount: 0,
    }
  }

  const aiConfig = useAiAssistantStore.getState().aiConfig
  if (aiConfig.enabled === false || !aiConfig.apiKey?.trim()) {
    return {
      sentences,
      enrichedCount: 0,
      skippedReason: 'ai-not-configured',
      failedCount: 0,
    }
  }

  const result = [...sentences]
  const fastConfig = resolveFastEnrichConfig(aiConfig)
  const BATCH_SIZE = 5
  let enrichedCount = 0
  let failedCount = 0

  onProgress?.({ done: 0, total: incompleteIndices.length })

  for (let offset = 0; offset < incompleteIndices.length; offset += BATCH_SIZE) {
    const batchIndices = incompleteIndices.slice(offset, offset + BATCH_SIZE)
    const payload = batchIndices.map((idx) => {
      const s = sentences[idx]
      const words = parseSentenceIntoWords(s.sentenceEn)
      return {
        index: idx,
        sentenceEn: s.sentenceEn,
        sentenceZh: s.sentenceZh,
        tokens: words.map((w) => ({ text: w.rawText, cleanText: w.cleanWord })),
      }
    })

    const messages: AiChatMessage[] = [
      { role: 'system', content: ENRICH_SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) },
    ]

    try {
      const reply = await callAiChatCompletion(fastConfig, messages)
      const parsed = extractJsonArrayFromReply(reply)
      if (!Array.isArray(parsed)) {
        failedCount += batchIndices.length
      } else {
        const byIndex = new Map<number, Record<string, unknown>>()
        for (const row of parsed) {
          if (isRecord(row) && typeof row.index === 'number') {
            byIndex.set(row.index, row)
          }
        }

        for (const idx of batchIndices) {
          const row = byIndex.get(idx)
          if (!row) {
            failedCount += 1
            continue
          }

          const orig = result[idx]
          const status = completeness[idx] ?? { keywords: false, grammar: false }

          // 若原始 JSON 的某一部分已完整，严格保留原样，只补缺失项
          const nextKeywords = status.keywords
            ? orig.keywords
            : Array.isArray(row.keywords)
              ? (row.keywords as unknown[])
                  .map((k, ki) => normalizeKeywordItem(k, ki))
                  .filter((k): k is SentenceKeywordItem => k !== null)
              : orig.keywords

          let nextGrammar = orig.grammar
          if (!status.grammar && isRecord(row.grammar) && Array.isArray(row.grammar.tokens)) {
            const normTokens = (row.grammar.tokens as unknown[])
              .map(normalizeTokenGrammar)
              .filter((t): t is SentenceTokenGrammar => t !== null)
            if (normTokens.length > 0) {
              nextGrammar = {
                patternZh: nonEmptyString(row.grammar.patternZh) || orig.grammar?.patternZh || '练习句型',
                patternCode: nonEmptyString(row.grammar.patternCode) || orig.grammar?.patternCode || 'Sentence',
                summary: nonEmptyString(row.grammar.summary) || orig.grammar?.summary || '',
                tokens: normTokens,
              }
            }
          }

          result[idx] = {
            ...orig,
            keywords: nextKeywords,
            grammar: nextGrammar,
          }
          enrichedCount += 1
        }
      }
    } catch (err) {
      console.warn('[sentenceImport] AI enrich batch failed, fallback to local:', err)
      failedCount += batchIndices.length
    }

    onProgress?.({
      done: Math.min(offset + batchIndices.length, incompleteIndices.length),
      total: incompleteIndices.length,
    })
  }

  return {
    sentences: result,
    enrichedCount,
    failedCount,
  }
}
