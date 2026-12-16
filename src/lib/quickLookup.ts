/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import type { WordItem } from '@/types'
import { dictionaryLoader } from '@/core/dictionaryLoader'
import { getWordFromAiCache } from '@/db'
import { queryAiWordCore } from '@/lib/aiWordCore'
import { callAiChatCompletion, type AiChatMessage, type AiClientConfig } from '@/lib/aiClient'
import { AiDictionaryLookupError } from '@/lib/aiPrompts'
import { isLikelyEnglishWord } from '@/lib/wordValidation'

export type QuickLookupIntent = 'empty' | 'word' | 'translate'

/**
 * 自动识别用户输入意图：
 * - 单个合法英文单词 → 'word'（走词典秒查）
 * - 短语、英文句子、含中文文本 → 'translate'（走轻量中英互译）
 */
export function detectQuickLookupIntent(raw: string): QuickLookupIntent {
  const trimmed = raw.trim()
  if (!trimmed) return 'empty'
  if (isLikelyEnglishWord(trimmed)) return 'word'
  return 'translate'
}

export type QuickWordLookupOutcome =
  | { status: 'found'; word: WordItem; source: 'cache' | 'lexicon' | 'ai' }
  | { status: 'not_found' }
  | { status: 'need_ai' }
  | { status: 'error'; message: string }

export async function lookupQuickWord(
  rawWord: string,
  aiConfig?: AiClientConfig & { enabled?: boolean }
): Promise<QuickWordLookupOutcome> {
  const clean = rawWord.trim()
  if (!clean) return { status: 'not_found' }

  // 1. 先查 IndexedDB 离线词库 & AI 缓存（0 延迟）
  const cached = await getWordFromAiCache(clean)
  if (cached) {
    return { status: 'found', word: cached, source: 'cache' }
  }

  // 2. 再查 5 大内置词库内存去重索引
  let localEntry = dictionaryLoader.getLocalLexiconEntrySync(clean)
  if (!localEntry) {
    await dictionaryLoader.ensureLexiconIndex()
    localEntry = dictionaryLoader.getLocalLexiconEntrySync(clean)
  }
  if (localEntry) {
    const built = dictionaryLoader.buildWordItemFromEntry({
      name: clean.toLowerCase(),
      trans: localEntry.trans,
      usphone: localEntry.usphone,
      ukphone: localEntry.ukphone,
    })
    return { status: 'found', word: built, source: 'lexicon' }
  }

  // 3. 本地未收录时，若已配置 AI 则走 AI 核验与基础补全
  const hasAi = Boolean(aiConfig && aiConfig.enabled !== false && aiConfig.apiKey?.trim())
  if (!hasAi || !aiConfig) {
    return { status: 'need_ai' }
  }

  try {
    const generated = await queryAiWordCore(aiConfig, clean)
    if (!generated) return { status: 'not_found' }
    return { status: 'found', word: generated, source: 'ai' }
  } catch (err) {
    if (err instanceof AiDictionaryLookupError) {
      return { status: 'not_found' }
    }
    const rawMsg = err instanceof Error ? err.message : ''
    const message = /401|403|auth|api[\s_-]?key|invalid.*key|unauthorized/i.test(rawMsg)
      ? 'AI 模型配置无效，请前往「偏好设置 → AI 模型」检查 API Key。'
      : 'AI 查词失败，请检查网络或模型配置。'
    return { status: 'error', message }
  }
}

export interface QuickTranslationData {
  direction: 'en2zh' | 'zh2en'
  sourceText: string
  translation: string
  alternatives: string[]
  note?: string
}

export type QuickTranslateOutcome =
  | { status: 'ok'; data: QuickTranslationData }
  | { status: 'need_ai' }
  | { status: 'error'; message: string }

function resolveFastTranslateConfig(config: AiClientConfig): AiClientConfig {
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
    maxTokens: 600,
  }
}

const QUICK_TRANSLATE_SYSTEM_PROMPT = `你是 LinguaLoop 轻量快译引擎。请将用户输入的短语或句子在中英之间准确自然地互译，严格只输出单个合法 JSON 对象，不要输出任何额外说明或 Markdown 代码块：
{
  "direction": "en2zh 或 zh2en",
  "translation": "最自然地道的主译文",
  "alternatives": ["1到2个常见替代表达（可为空数组）"],
  "note": "一句不超过25字的用法或语境提示（可选）"
}
规则：
1. 若输入以英文为主，direction 为 "en2zh"，translation 为简洁自然的中文；
2. 若输入含中文，direction 为 "zh2en"，translation 为地道英文；
3. 严禁长篇大论，保持极简清晰。`

function parseQuickTranslateReply(reply: string, sourceText: string): QuickTranslationData {
  const cleaned = reply
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()

  const fallbackDirection: 'en2zh' | 'zh2en' = /[\u4e00-\u9fff]/.test(sourceText) ? 'zh2en' : 'en2zh'

  try {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    const jsonSlice = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned
    const parsed = JSON.parse(jsonSlice) as {
      direction?: unknown
      translation?: unknown
      alternatives?: unknown
      note?: unknown
    }
    if (parsed && typeof parsed.translation === 'string' && parsed.translation.trim()) {
      const dir =
        parsed.direction === 'en2zh' || parsed.direction === 'zh2en'
          ? parsed.direction
          : fallbackDirection
      const alternatives = Array.isArray(parsed.alternatives)
        ? parsed.alternatives
            .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
            .map((s) => s.trim())
            .slice(0, 3)
        : []
      const note = typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim() : undefined
      return {
        direction: dir,
        sourceText,
        translation: parsed.translation.trim(),
        alternatives,
        note,
      }
    }
  } catch {
    // 模型偶发返回纯文本时优雅降级
  }

  return {
    direction: fallbackDirection,
    sourceText,
    translation: cleaned || '未能生成译文，请重试。',
    alternatives: [],
  }
}

export async function translateQuickText(
  rawText: string,
  aiConfig?: AiClientConfig & { enabled?: boolean }
): Promise<QuickTranslateOutcome> {
  const sourceText = rawText.trim()
  if (!sourceText) return { status: 'error', message: '请输入需要翻译的内容' }

  const hasAi = Boolean(aiConfig && aiConfig.enabled !== false && aiConfig.apiKey?.trim())
  if (!hasAi || !aiConfig) {
    return { status: 'need_ai' }
  }

  const messages: AiChatMessage[] = [
    { role: 'system', content: QUICK_TRANSLATE_SYSTEM_PROMPT },
    { role: 'user', content: sourceText },
  ]

  try {
    const reply = await callAiChatCompletion(resolveFastTranslateConfig(aiConfig), messages)
    return {
      status: 'ok',
      data: parseQuickTranslateReply(reply, sourceText),
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : ''
    const message = /401|403|auth|api[\s_-]?key|invalid.*key|unauthorized/i.test(rawMsg)
      ? 'AI 模型配置无效，请前往「偏好设置 → AI 模型」检查 API Key。'
      : '快译请求失败，请检查网络或模型配置。'
    return { status: 'error', message }
  }
}

