/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

/**
 * OpenAI 兼容协议大模型客户端
 * 支持 DeepSeek、字节豆包 (Doubao/Ark)、ChatGPT/OpenAI、通义千问 (Qwen) 以及各类自定义中转/本地端点 (Ollama 等)
 *
 * 核心涵盖两大使用场景：
 * 1. 智能问答场景 (高级英语老师，拒绝非英语学习话题)
 * 2. 单词查询场景 (AI 字典，依照词库标准与规则生成结构化 JSON)
 */

import type { RawDictEntry } from '@/core/dictionaryLoader'
import {
  buildWordCoreQueryMessages,
  buildWordEtymologyQueryMessages,
  buildWordExamplesQueryMessages,
  buildWordPhrasesQueryMessages,
  buildWordSyllablesQueryMessages,
  extractJsonFromAiReply,
} from '@/lib/aiPrompts'
import { KNOWN_SYLLABLE_OVERRIDES } from '@/lib/syllables'
import { isValidSyllableIpa, normalizeSyllableIpa, type SyllableAccent } from '@/lib/syllableAudio'

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}
export interface AiClientConfig {
  enabled?: boolean
  endpoint: string
  apiKey: string
  model: string
  provider?: string
  temperature?: number
  maxTokens?: number
}

export function getAiConfigFingerprint(config: AiClientConfig): string {
  return `${config.enabled !== false}::${config.endpoint}::${config.model}::${config.apiKey}`
}

class UpstreamHttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'UpstreamHttpError'
    this.status = status
  }
}

/** 规范化拼接 chat/completions 端点 */
export function resolveChatCompletionsUrl(rawEndpoint: string): string {
  let clean = (rawEndpoint || '').trim().replace(/\/+$/, '')
  if (!clean || clean === 'https://api.deepseek.com/v1') {
    clean = 'https://api.deepseek.com'
  }
  // 若用户输入的地址已包含 /chat/completions，直接使用
  if (clean.endsWith('/chat/completions')) {
    return clean
  }
  return `${clean}/chat/completions`
}
/** 测试大模型连通性与 Key 有效性 (含代理 fallback) */
export async function testAiConnection(
  config: AiClientConfig
): Promise<{ success: boolean; latencyMs?: number; error?: string }> {
  if (!config.apiKey?.trim()) {
    return { success: false, error: '请先填写 API Key' }
  }

  const url = resolveChatCompletionsUrl(config.endpoint)
  const startTime = Date.now()

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 12000)

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.model || 'deepseek-flash',
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 5,
        temperature: 0.1,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)
    const latencyMs = Date.now() - startTime

    if (!res.ok) {
      let errMsg = `HTTP ${res.status}`
      try {
        const errJson = await res.json()
        errMsg = errJson?.error?.message || errJson?.message || errMsg
      } catch {
        const rawText = await res.text()
        if (rawText) errMsg = rawText.slice(0, 120)
      }
      return { success: false, error: errMsg, latencyMs }
    }

    const data = await res.json()
    if (!data?.choices || data.choices.length === 0) {
      return { success: false, error: '响应格式不符合预期，未返回 choices', latencyMs }
    }

    return { success: true, latencyMs }
  } catch (err: unknown) {
    // 若浏览器直连出现网络故障/跨域错误，复用通用非流式代理。
    try {
      const proxyController = new AbortController()
      const proxyTimeoutId = setTimeout(() => proxyController.abort(), 12000)
      const proxyRes = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: config.endpoint,
          apiKey: config.apiKey,
          model: config.model,
          messages: [{ role: 'user', content: 'Hi' }],
          maxTokens: 5,
          temperature: 0.1,
          stream: false,
        }),
        signal: proxyController.signal,
      })
      clearTimeout(proxyTimeoutId)
      const latencyMs = Date.now() - startTime
      const data = await proxyRes.json()
      if (!proxyRes.ok) {
        return {
          success: false,
          error: data?.error?.message || `HTTP ${proxyRes.status}`,
          latencyMs,
        }
      }
      return data?.choices?.length
        ? { success: true, latencyMs }
        : { success: false, error: '响应格式不符合预期，未返回 choices', latencyMs }
    } catch {
      // 忽略代理降级失败，保留原始异常
    }

    const latencyMs = Date.now() - startTime
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        return { success: false, error: '连接超时 (12秒无响应)，请检查网络或接口地址', latencyMs }
      }
      return { success: false, error: err.message || '网络连接异常或存在跨域(CORS)限制', latencyMs }
    }
    return { success: false, error: '未知网络错误', latencyMs }
  }
}

/**
 * 从 SSE 数据流 (ReadableStream) 中实时逐行解析并触发 onChunk 回调
 */
async function readSseStream(
  response: Response,
  onChunk: (chunk: string) => void
): Promise<string> {
  if (!response.body) {
    throw new Error('未接收到流式响应数据')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let accumulated = ''
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        if (trimmed === 'data: [DONE]') continue

        if (trimmed.startsWith('data:')) {
          const jsonStr = trimmed.slice(5).trim()
          if (!jsonStr) continue
          try {
            const parsed = JSON.parse(jsonStr)
            const delta = parsed?.choices?.[0]?.delta
            const chunk = delta?.content ?? ''
            if (chunk) {
              accumulated += chunk
              onChunk(chunk)
            }
          } catch {
            // 忽略未成完整 JSON 的片段行
          }
        }
      }
    }

    // 读完后如果末尾仍有缓冲区数据
    if (buffer.trim().startsWith('data:') && !buffer.includes('[DONE]')) {
      try {
        const parsed = JSON.parse(buffer.trim().slice(5).trim())
        const chunk = parsed?.choices?.[0]?.delta?.content ?? ''
        if (chunk) {
          accumulated += chunk
          onChunk(chunk)
        }
      } catch {
        // ignore
      }
    }
  } finally {
    reader.releaseLock()
  }

  return accumulated
}

/**
 * 场景一：智能问答对话接口（流式输出 / 流水输出）
 * 专供对话场景使用，通过 SSE 协议实现打字机逐字输出效果
 */
export async function streamAiChatCompletion(
  config: AiClientConfig,
  messages: AiChatMessage[],
  onChunk: (chunk: string) => void,
  signal?: AbortSignal
): Promise<string> {
  if (config.enabled === false || !config.apiKey?.trim()) {
    throw new Error('AI 未启用或未配置 API Key。')
  }

  const url = resolveChatCompletionsUrl(config.endpoint)

  // 1. 尝试直接请求远端大模型流式端点 (stream: true)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: config.temperature ?? 0.7,
        max_tokens: config.maxTokens ?? 4096,
        stream: true,
      }),
      signal,
    })

    if (!res.ok) {
      let errMsg = `接口返回状态码 ${res.status}`
      try {
        const errJson = await res.json()
        errMsg = errJson?.error?.message || errJson?.message || errMsg
      } catch {
        const rawText = await res.text()
        if (rawText) errMsg = rawText.slice(0, 150)
      }
      throw new UpstreamHttpError(res.status, errMsg)
    }

    // 若远端返回的是 SSE 流或数据体
    if (res.headers.get('content-type')?.includes('text/event-stream') || res.body) {
      return await readSseStream(res, onChunk)
    }

    // 兜底：若远端强行返回了完整 JSON
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content || ''
    if (content) {
      onChunk(content)
      return content
    }
    throw new Error('未获取到有效流式响应')
  } catch (err: unknown) {
    if (signal?.aborted) {
      throw new Error('用户已中断生成')
    }
    // 上游已明确返回 HTTP 业务/鉴权错误（如 401/403/400），无需再走代理重复请求一次
    if (err instanceof UpstreamHttpError) {
      throw err
    }

    // 2. 直连遇到跨域 CORS 或网络拦截时，降级通过本地 Next.js 服务端路由流式代理
    try {
      const proxyRes = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: config.endpoint,
          apiKey: config.apiKey,
          model: config.model,
          messages,
          temperature: config.temperature ?? 0.7,
          maxTokens: config.maxTokens ?? 4096,
          stream: true,
        }),
        signal,
      })

      if (proxyRes.ok) {
        if (proxyRes.headers.get('content-type')?.includes('text/event-stream') || proxyRes.body) {
          return await readSseStream(proxyRes, onChunk)
        }
        const data = await proxyRes.json()
        const content = data?.choices?.[0]?.message?.content || ''
        if (content) {
          onChunk(content)
          return content
        }
      } else {
        const errJson = await proxyRes.json().catch(() => null)
        if (errJson?.error?.message) {
          throw new Error(errJson.error.message)
        }
      }
    } catch (proxyErr) {
      if (proxyErr instanceof Error && !proxyErr.message.includes('Failed to fetch')) {
        throw proxyErr
      }
    }

    if (err instanceof Error) {
      throw err
    }
    throw new Error('网络请求异常，请检查接口与网络连接。')
  }
}

/**
 * 场景二：单词查询非流式请求接口（非流式 / 一次性返回）
 * 专供词典场景或不需要打字机流式输出的结构化数据提取
 */
export async function callAiChatCompletion(
  config: AiClientConfig,
  messages: AiChatMessage[],
  signal?: AbortSignal
): Promise<string> {
  if (config.enabled === false || !config.apiKey?.trim()) {
    throw new Error('AI 未启用或未配置 API Key。')
  }

  const url = resolveChatCompletionsUrl(config.endpoint)
  const controller = new AbortController()
  const abortFromCaller = () => controller.abort()
  signal?.addEventListener('abort', abortFromCaller, { once: true })
  if (signal?.aborted) controller.abort()
  // 延迟请求超时时间至 120 秒，为带思考推理的模型预留充足时间
  const timeoutId = setTimeout(() => controller.abort(), 120000)

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: config.temperature ?? 0.7,
        max_tokens: config.maxTokens ?? 4096,
        stream: false, // 严格非流式
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      let errMsg = `接口返回状态码 ${res.status}`
      try {
        const errJson = await res.json()
        errMsg = errJson?.error?.message || errJson?.message || errMsg
      } catch {
        const rawText = await res.text()
        if (rawText) errMsg = rawText.slice(0, 150)
      }
      throw new UpstreamHttpError(res.status, errMsg)
    }

    const data = await res.json()
    const choice = data?.choices?.[0]
    let reply = choice?.message?.content || choice?.text

    // 若 content 为空但 reasoning_content 中包含 "name" 字段，尝试从 reasoning_content 救回 JSON
    if ((!reply || !reply.trim()) && choice?.message?.reasoning_content) {
      if (choice.message.reasoning_content.includes('"name"')) {
        reply = choice.message.reasoning_content
      }
    }

    if (typeof reply !== 'string' || !reply.trim()) {
      if (choice?.message?.reasoning_content) {
        throw new Error('思考模型（如 R1/Reasoner）在推理阶段耗尽了 Token，未输出最终单词数据。已自动优化模型参数，请重试或在设置中选择 deepseek-flash。')
      }
      throw new Error('模型未返回合法的文本内容，请检查模型服务或 API 配置。')
    }

    return reply
  } catch (err: unknown) {
    if (signal?.aborted) {
      signal.removeEventListener('abort', abortFromCaller)
      throw new Error('用户已中断生成')
    }
    // 上游已明确返回 HTTP 业务/鉴权错误（如 401/403/400），无需再走代理重复请求一次
    if (err instanceof UpstreamHttpError) {
      throw err
    }

    // 若直连遇到跨域 CORS 或网络故障，自动通过本地 Next.js 服务端路由非流式代理
    try {
      const proxyRes = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: config.endpoint,
          apiKey: config.apiKey,
          model: config.model,
          messages,
          temperature: config.temperature ?? 0.7,
          maxTokens: config.maxTokens ?? 4096,
          stream: false, // 严格非流式
        }),
        signal: controller.signal,
      })

      if (proxyRes.ok) {
        const proxyData = await proxyRes.json()
        const choice = proxyData?.choices?.[0]
        let reply = choice?.message?.content || choice?.text

        // 若代理返回的 content 为空但思考草稿中存在 JSON，尝试从草稿中提取
        if ((!reply || !reply.trim()) && choice?.message?.reasoning_content) {
          if (choice.message.reasoning_content.includes('"name"')) {
            reply = choice.message.reasoning_content
          }
        }

        if (typeof reply === 'string' && reply.trim()) {
          return reply
        }

        if (choice?.message?.reasoning_content) {
          throw new Error('思考模型（如 R1/Reasoner）在推理阶段耗尽了 Token，未输出最终单词数据。已自动优化模型参数，请重试或在设置中选择 deepseek-flash。')
        }
      } else {
        const errJson = await proxyRes.json().catch(() => null)
        if (errJson?.error?.message) {
          throw new Error(errJson.error.message)
        }
      }
    } catch (proxyErr) {
      if (proxyErr instanceof Error && !proxyErr.message.includes('Failed to fetch')) {
        throw proxyErr
      }
    }

    if (err instanceof Error) {
      signal?.removeEventListener('abort', abortFromCaller)
      if (err.name === 'AbortError') {
        throw new Error('AI 词典生成请求响应超时 (超过 120 秒)，没有等到模型结果，请稍后再试。')
      }
      throw err
    }
    throw new Error('网络请求异常，请检查接口与网络连接。')
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', abortFromCaller)
  }
}

function resolveDictionaryConfig(config: AiClientConfig, maxTokens: number): AiClientConfig {
  let model = config.model?.trim() || 'deepseek-flash'
  const lowerModel = model.toLowerCase()
  const lowerEndpoint = (config.endpoint || '').toLowerCase()

  if (lowerModel.includes('reasoner') || lowerModel.includes('r1')) {
    if (lowerEndpoint.includes('siliconflow')) {
      model = 'deepseek-ai/DeepSeek-V3'
    } else {
      model = 'deepseek-flash'
    }
  }

  return {
    ...config,
    model,
    temperature: 0.1,
    maxTokens,
  }
}

async function fetchDictionarySection(
  config: AiClientConfig,
  messages: AiChatMessage[],
  maxTokens: number,
  signal?: AbortSignal
): Promise<RawDictEntry | null> {
  if (config.enabled === false || !config.apiKey?.trim()) return null
  const rawReply = await callAiChatCompletion(
    resolveDictionaryConfig(config, maxTokens),
    messages,
    signal
  )
  return extractJsonFromAiReply(rawReply)
}

function assertMatchingWord(entry: RawDictEntry, word: string) {
  if (entry.name.trim().toLowerCase() !== word.trim().toLowerCase()) {
    throw new Error('模型返回的单词与查询目标不一致')
  }
}

export function hasValidEtymology(value: RawDictEntry['etymology']): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const hasValidPart = (part: unknown) => {
    if (part === undefined || part === null) return true
    if (!part || typeof part !== 'object' || Array.isArray(part)) return false
    const candidate = part as { form?: unknown; meaning?: unknown }
    return (
      typeof candidate.form === 'string' &&
      Boolean(candidate.form.trim()) &&
      typeof candidate.meaning === 'string' &&
      Boolean(candidate.meaning.trim())
    )
  }

  const textFields = [value.derivation, value.origin, value.memoryHook]
  const hasContent =
    [value.prefix, value.root, value.suffix].some(
      (part) => part !== undefined && part !== null && hasValidPart(part)
    ) ||
    textFields.some((item) => typeof item === 'string' && Boolean(item.trim()))

  return hasContent && (
    hasValidPart(value.prefix) &&
    hasValidPart(value.root) &&
    hasValidPart(value.suffix) &&
    textFields.every(
      (item) => item === undefined || (typeof item === 'string' && Boolean(item.trim()))
    )
  )
}

/** 首屏基础数据：音标与释义。 */
export async function fetchAiDictionaryWordCore(
  config: AiClientConfig,
  word: string,
  signal?: AbortSignal
): Promise<RawDictEntry | null> {
  const entry = await fetchDictionarySection(
    config,
    buildWordCoreQueryMessages(word),
    2048,
    signal
  )
  if (!entry) return null
  assertMatchingWord(entry, word)
  if (
    !entry.trans?.length ||
    entry.trans.some((item) => typeof item !== 'string' || !item.trim()) ||
    !entry.usphone?.trim() ||
    !entry.ukphone?.trim()
  ) {
    throw new Error('模型返回的音标或释义数据不完整')
  }
  return entry
}
/** 单词拼读：只生成音节拆分与哑音下标。 */
export async function fetchAiDictionaryWordSyllables(
  config: AiClientConfig,
  word: string,
  core: Pick<RawDictEntry, 'trans' | 'usphone' | 'ukphone'>,
  signal?: AbortSignal
): Promise<RawDictEntry | null> {
  const entry = await fetchDictionarySection(
    config,
    buildWordSyllablesQueryMessages(word, core),
    2048,
    signal
  )
  if (!entry) return null
  assertMatchingWord(entry, word)
  const cleanWord = word.trim().toLowerCase()
  if (KNOWN_SYLLABLE_OVERRIDES[cleanWord]) {
    entry.syllables = KNOWN_SYLLABLE_OVERRIDES[cleanWord]
  }
  if (cleanWord === 'orange') {
    entry.silentIndices = [5]
  }

  // 容错处理：若哑音数组为 undefined 或 null，自动兜底为空数组
  if (!Array.isArray(entry.silentIndices)) {
    entry.silentIndices = []
  }

  // 容错处理：若音节中含有连字符或多余空格，自动清理
  if (Array.isArray(entry.syllables)) {
    entry.syllables = entry.syllables
      .map((s) => (typeof s === 'string' ? s.replace(/[-·•\s]/g, '').trim() : ''))
      .filter(Boolean)
  }

  // 清理并校验逐音节 IPA（去掉斜杠和 (r) 括号，长度与 syllables 一致且每项过白名单正则）
  const sanitizePhones = (
    phones: unknown,
    expectedLen: number,
    accent: SyllableAccent
  ): string[] | undefined => {
    if (!Array.isArray(phones) || phones.length !== expectedLen) return undefined
    const cleaned = phones.map((p) => {
      if (typeof p !== 'string') return ''
      let s = p.replace(/^\/+|\/+$/g, '').replace(/\s+/g, '').trim()
      s = accent === 'uk' ? s.replace(/\(r\)/gi, '') : s.replace(/\(r\)/gi, 'r')
      return s
    })
    const allValid = cleaned.every(
      (p) => Boolean(p) && isValidSyllableIpa(normalizeSyllableIpa(p, accent))
    )
    return allValid ? cleaned : undefined
  }
  const sylLen = Array.isArray(entry.syllables) ? entry.syllables.length : 0
  entry.syllablePhonesUs = sanitizePhones(entry.syllablePhonesUs, sylLen, 'us')
  entry.syllablePhonesUk = sanitizePhones(entry.syllablePhonesUk, sylLen, 'uk')

  const silentIndices = entry.silentIndices
  if (
    !entry.syllables?.length ||
    entry.syllables.some(
      (syllable) => typeof syllable !== 'string' || !syllable.trim()
    ) ||
    entry.syllables.join('').toLowerCase() !== word.trim().toLowerCase() ||
    !Array.isArray(silentIndices) ||
    silentIndices.some(
      (index) => !Number.isInteger(index) || index < 0 || index >= word.trim().length
    ) ||
    silentIndices.some((index, position) =>
      position > 0 ? index <= silentIndices[position - 1] : false
    )
  ) {
    throw new Error('模型返回的拼读拆分数据不完整')
  }
  return entry
}
/** 单词短语：只生成常用固定搭配。 */
export async function fetchAiDictionaryWordPhrases(
  config: AiClientConfig,
  word: string,
  trans: string[],
  signal?: AbortSignal
): Promise<RawDictEntry | null> {
  const entry = await fetchDictionarySection(
    config,
    buildWordPhrasesQueryMessages(word, trans),
    3072,
    signal
  )
  if (!entry) return null
  assertMatchingWord(entry, word)
  if (
    !entry.phrases?.length ||
    entry.phrases.some(
      (phrase) =>
        typeof phrase.en !== 'string' ||
        !phrase.en.trim() ||
        typeof phrase.cn !== 'string' ||
        !phrase.cn.trim()
    )
  ) {
    throw new Error('模型返回的短语数据不完整')
  }
  return entry
}

/** 词根词源：只生成构词法与词源信息。 */
export async function fetchAiDictionaryWordEtymology(
  config: AiClientConfig,
  word: string,
  trans: string[],
  signal?: AbortSignal
): Promise<RawDictEntry | null> {
  const entry = await fetchDictionarySection(
    config,
    buildWordEtymologyQueryMessages(word, trans),
    3072,
    signal
  )
  if (!entry) return null
  assertMatchingWord(entry, word)
  if (!hasValidEtymology(entry.etymology)) {
    throw new Error('模型返回的词根词源数据不完整')
  }
  return entry
}

/** 后台语境数据：覆盖核心释义的双语例句。 */
export async function fetchAiDictionaryWordExamples(
  config: AiClientConfig,
  word: string,
  trans: string[],
  signal?: AbortSignal
): Promise<RawDictEntry | null> {
  const entry = await fetchDictionarySection(
    config,
    buildWordExamplesQueryMessages(word, trans),
    4096,
    signal
  )
  if (!entry) return null
  assertMatchingWord(entry, word)
  const expectedCount = trans.length === 1 ? 2 : trans.length
  if (
    entry.examples?.length !== expectedCount ||
    entry.examples.some(
      (example) =>
        typeof example.en !== 'string' ||
        !example.en.trim() ||
        typeof example.cn !== 'string' ||
        !example.cn.trim()
    )
  ) {
    throw new Error(`模型返回的例句数据不完整，应生成 ${expectedCount} 条`)
  }
  return entry
}
