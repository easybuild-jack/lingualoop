/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import {
  analyzeSentenceIpa,
  cleanIpaToken,
  type ReadingSentence,
} from '@/resources/readingData'
import { callAiChatCompletion, type AiChatMessage, type AiClientConfig } from '@/lib/aiClient'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'

export interface ReadingSentenceCompleteness {
  needsZh: boolean
  missingWords: string[]
}

export interface ParsedReadingImportResult {
  paragraphs: ReadingSentence[][]
  /** 与 paragraphs 结构一一对应，标记每句是否缺译文或本地词典未命中的词 */
  completeness: ReadingSentenceCompleteness[][]
  totalSentences: number
  missingZhCount: number
  missingIpaCount: number
  incompleteCount: number
}

export interface EnrichReadingResult {
  paragraphs: ReadingSentence[][]
  enrichedCount: number
  skippedReason?: 'already-complete' | 'ai-not-configured'
  failedCount: number
}

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'fig',
  'no',
  'vol',
  'inc',
  'ltd',
  'co',
  'e.g',
  'i.e',
  'u.s',
  'u.k',
])

/**
 * 将一段连续英文按句末标点切分为单句数组，尽量避免在常见缩写（Mr. / Dr. / e.g.）或小数点处误切。
 */
export function splitEnglishParagraphIntoSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []

  const sentences: string[] = []
  let start = 0

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    if (ch !== '.' && ch !== '!' && ch !== '?') continue

    // 跳过连续省略号或多重标点（如 ... / ?!）直到最后一个标点
    while (i + 1 < normalized.length && (normalized[i + 1] === '.' || normalized[i + 1] === '!' || normalized[i + 1] === '?')) {
      i++
    }

    // 跳过紧跟在句末标点后的右引号或右括号
    let endIdx = i + 1
    while (
      endIdx < normalized.length &&
      (normalized[endIdx] === '"' ||
        normalized[endIdx] === "'" ||
        normalized[endIdx] === '”' ||
        normalized[endIdx] === '’' ||
        normalized[endIdx] === ')')
    ) {
      endIdx++
    }

    // 必须位于字符串末尾或后跟空白字符，避免在小数点（3.14）或网址处切分
    const nextChar = normalized[endIdx]
    if (nextChar !== undefined && !/\s/.test(nextChar)) {
      continue
    }

    // 若以单个句点结尾，检查前一个词是否为常见缩写或单字母缩写（如 A. / J.）
    if (ch === '.') {
      const fragmentBeforeDot = normalized.slice(start, i)
      const wordMatch = fragmentBeforeDot.match(/([A-Za-z]+(?:\.[A-Za-z]+)*)$/)
      if (wordMatch) {
        const tokenLower = wordMatch[1].toLowerCase()
        if (ABBREVIATIONS.has(tokenLower) || (tokenLower.length === 1 && nextChar !== undefined)) {
          continue
        }
      }
    }

    const piece = normalized.slice(start, endIdx).trim()
    if (piece) {
      sentences.push(piece)
    }
    start = endIdx
    while (start < normalized.length && /\s/.test(normalized[start])) {
      start++
    }
  }

  const tail = normalized.slice(start).trim()
  if (tail) {
    sentences.push(tail)
  }

  return sentences
}

/**
 * 解析阅读文章上传内容：
 * 1. 空行分段
 * 2. 支持三段式 `英文 | 音标 | 译文`
 * 3. 支持两段式 `英文 | 译文`（自动用本地词典生成音标，记录未命中词供 AI 补全）
 * 4. 支持纯英文行/段落（自动分句 + 本地词典生成音标，译文留空供 AI 补全或默认兜底）
 */
export function parseReadingImportContent(raw: string): ParsedReadingImportResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return {
      paragraphs: [],
      completeness: [],
      totalSentences: 0,
      missingZhCount: 0,
      missingIpaCount: 0,
      incompleteCount: 0,
    }
  }

  const blocks = trimmed.split(/\r?\n\s*\r?\n/)
  const paragraphs: ReadingSentence[][] = []
  const completeness: ReadingSentenceCompleteness[][] = []

  let totalSentences = 0
  let missingZhCount = 0
  let missingIpaCount = 0
  let incompleteCount = 0

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)

    const paraSentences: ReadingSentence[] = []
    const paraCompleteness: ReadingSentenceCompleteness[] = []

    for (const line of lines) {
      if (line.includes('|')) {
        const parts = line.split('|').map((s) => s.trim())
        if (parts.length >= 3 && parts[0]) {
          const cleanedIpa = parts[1]
            .split(/\s+/)
            .map((t) => cleanIpaToken(t))
            .filter(Boolean)
            .join(' ')
          const zh = parts.slice(2).join(' | ').trim()
          const ipaAnalysis = cleanedIpa ? null : analyzeSentenceIpa(parts[0])
          const finalIpa = cleanedIpa || ipaAnalysis!.ipa
          const missingWords = ipaAnalysis ? ipaAnalysis.missingWords : []
          const needsZh = !zh

          paraSentences.push({ en: parts[0], ipa: finalIpa, zh })
          paraCompleteness.push({ needsZh, missingWords })
        } else if (parts.length === 2 && parts[0]) {
          const zh = parts[1].trim()
          const { ipa, missingWords } = analyzeSentenceIpa(parts[0])
          const needsZh = !zh

          paraSentences.push({ en: parts[0], ipa, zh })
          paraCompleteness.push({ needsZh, missingWords })
        }
      } else {
        // 纯英文行/段落：按英文句末标点自动分句，并用本地词典预生成音标兜底
        const splitSentences = splitEnglishParagraphIntoSentences(line)
        for (const en of splitSentences) {
          if (!/[A-Za-z0-9]/.test(en)) continue
          const { ipa, missingWords } = analyzeSentenceIpa(en)
          paraSentences.push({ en, ipa, zh: '' })
          paraCompleteness.push({ needsZh: true, missingWords })
        }
      }
    }

    if (paraSentences.length > 0) {
      paragraphs.push(paraSentences)
      completeness.push(paraCompleteness)
      for (const status of paraCompleteness) {
        totalSentences += 1
        if (status.needsZh) missingZhCount += 1
        if (status.missingWords.length > 0) missingIpaCount += 1
        if (status.needsZh || status.missingWords.length > 0) incompleteCount += 1
      }
    }
  }

  return {
    paragraphs,
    completeness,
    totalSentences,
    missingZhCount,
    missingIpaCount,
    incompleteCount,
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

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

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

const READING_ENRICH_SYSTEM_PROMPT = `你是英语文章阅读精读助手。请为给定的英文句子数组补全缺失的中文译文与生词 IPA 音标，严格只输出合法 JSON 数组，不要输出任何额外解释或 Markdown 文本。

输入每项包含：
- index: 句子编号
- en: 英文原句
- needsZh: 是否需要补全中文译文（true 时提供准确自然的中文翻译 zh；false 时可省略 zh）
- missingWords: 本地词典未收录的单词数组（非空时在 wordIpa 中给出每个词对应的标准美式或英式 IPA 音标，不含斜杠；空数组时可省略 wordIpa）

输出格式：
[
  {
    "index": 0,
    "zh": "自然流畅的中文译文",
    "wordIpa": {
      "example": "ɪɡˈzæmpl"
    }
  }
]

约束：
1. wordIpa 的键必须与 missingWords 中的小写单词一致，值为不含 / / 斜杠、不含空格的单个 IPA 音标；
2. 译文需忠实原文、简洁自然，符合中文阅读习惯。`

/**
 * 仅对缺失中文译文或存在本地词典未命中生词的句子调用 AI 补全：
 * - 若全部完整，直接返回不发请求；
 * - 若未配置 AI，直接返回本地词典兜底结果；
 * - 若某批 AI 请求失败，自动保留本地兜底结果，绝不阻塞导入。
 */
export async function enrichReadingArticleWithAi(
  parsed: ParsedReadingImportResult,
  onProgress?: (progress: { done: number; total: number }) => void
): Promise<EnrichReadingResult> {
  interface TargetRef {
    pIdx: number
    sIdx: number
    status: ReadingSentenceCompleteness
  }

  const targets: TargetRef[] = []
  for (let pIdx = 0; pIdx < parsed.paragraphs.length; pIdx++) {
    const para = parsed.paragraphs[pIdx]
    const statuses = parsed.completeness[pIdx] ?? []
    for (let sIdx = 0; sIdx < para.length; sIdx++) {
      const status = statuses[sIdx]
      if (status && (status.needsZh || status.missingWords.length > 0)) {
        targets.push({ pIdx, sIdx, status })
      }
    }
  }

  if (targets.length === 0) {
    return {
      paragraphs: parsed.paragraphs,
      enrichedCount: 0,
      skippedReason: 'already-complete',
      failedCount: 0,
    }
  }

  const aiConfig = useAiAssistantStore.getState().aiConfig
  if (aiConfig.enabled === false || !aiConfig.apiKey?.trim()) {
    return {
      paragraphs: parsed.paragraphs,
      enrichedCount: 0,
      skippedReason: 'ai-not-configured',
      failedCount: 0,
    }
  }

  const result = parsed.paragraphs.map((para) => para.map((s) => ({ ...s })))
  const fastConfig = resolveFastEnrichConfig(aiConfig)
  const BATCH_SIZE = 8
  const sessionWordIpaMap: Record<string, string> = {}
  let enrichedCount = 0
  let failedCount = 0

  onProgress?.({ done: 0, total: targets.length })

  for (let offset = 0; offset < targets.length; offset += BATCH_SIZE) {
    const batch = targets.slice(offset, offset + BATCH_SIZE)
    const payload = batch.map((item, localIdx) => {
      const sentence = result[item.pIdx][item.sIdx]
      const unresolvedWords = item.status.missingWords.filter((w) => !sessionWordIpaMap[w])
      return {
        index: localIdx,
        en: sentence.en,
        needsZh: item.status.needsZh,
        missingWords: unresolvedWords,
      }
    })

    // 若本批所有句子的译文已齐且缺失词均已被前面批次补出，直接本地合并跳过请求
    const needsRequest = payload.some((p) => p.needsZh || p.missingWords.length > 0)
    if (!needsRequest) {
      for (const item of batch) {
        const orig = result[item.pIdx][item.sIdx]
        result[item.pIdx][item.sIdx] = {
          ...orig,
          ipa: analyzeSentenceIpa(orig.en, sessionWordIpaMap).ipa,
        }
        enrichedCount += 1
      }
      onProgress?.({
        done: Math.min(offset + batch.length, targets.length),
        total: targets.length,
      })
      continue
    }

    const messages: AiChatMessage[] = [
      { role: 'system', content: READING_ENRICH_SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) },
    ]

    try {
      const reply = await callAiChatCompletion(fastConfig, messages)
      const parsedReply = extractJsonArrayFromReply(reply)
      if (!Array.isArray(parsedReply)) {
        failedCount += batch.length
      } else {
        const byIndex = new Map<number, Record<string, unknown>>()
        for (const row of parsedReply) {
          if (isRecord(row) && typeof row.index === 'number') {
            byIndex.set(row.index, row)
          }
        }

        for (let localIdx = 0; localIdx < batch.length; localIdx++) {
          const item = batch[localIdx]
          const row = byIndex.get(localIdx)
          if (!row) {
            failedCount += 1
            continue
          }

          const orig = result[item.pIdx][item.sIdx]
          let nextZh = orig.zh
          if (item.status.needsZh && typeof row.zh === 'string' && row.zh.trim()) {
            nextZh = row.zh.trim()
          }

          if (item.status.missingWords.length > 0 && isRecord(row.wordIpa)) {
            for (const [word, rawIpa] of Object.entries(row.wordIpa)) {
              if (typeof rawIpa === 'string' && rawIpa.trim()) {
                const cleanKey = word.replace(/[^a-zA-Z'-]/g, '').toLowerCase()
                // 单个词音标中去掉空格，避免破坏逐词空格对齐
                const cleaned = cleanIpaToken(rawIpa).replace(/\s+/g, '')
                if (cleanKey && cleaned) {
                  sessionWordIpaMap[cleanKey] = cleaned
                }
              }
            }
          }

          let nextIpa = orig.ipa
          if (item.status.missingWords.length > 0) {
            const hasAnyResolved = item.status.missingWords.some((w) => Boolean(sessionWordIpaMap[w]))
            if (hasAnyResolved) {
              nextIpa = analyzeSentenceIpa(orig.en, sessionWordIpaMap).ipa
            }
          }

          result[item.pIdx][item.sIdx] = {
            ...orig,
            ipa: nextIpa,
            zh: nextZh,
          }
          enrichedCount += 1
        }
      }
    } catch (err) {
      console.warn('[readingImport] AI enrich batch failed, fallback to local:', err)
      // 即使本批失败，仍合入前面批次已获取的生词音标
      for (const item of batch) {
        if (item.status.missingWords.some((w) => Boolean(sessionWordIpaMap[w]))) {
          const orig = result[item.pIdx][item.sIdx]
          result[item.pIdx][item.sIdx] = {
            ...orig,
            ipa: analyzeSentenceIpa(orig.en, sessionWordIpaMap).ipa,
          }
        }
      }
      failedCount += batch.length
    }

    onProgress?.({
      done: Math.min(offset + batch.length, targets.length),
      total: targets.length,
    })
  }

  return {
    paragraphs: result,
    enrichedCount,
    failedCount,
  }
}

