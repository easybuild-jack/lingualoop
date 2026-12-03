/**
 * 口语陪练的对话引擎。
 *
 * 负责三件事：
 * 1. 把场景、等级、纠错模式拼成角色扮演提示词；
 * 2. 调用「AI 模型配置」里那套大模型（口语不复用它的 systemPrompt，但共用 Endpoint / Key / Model）；
 * 3. 把模型返回的「正文 + ###FEEDBACK### + JSON」拆成可朗读的分句、中文翻译、纠错与生词。
 *
 * 这里不涉及语音：文本拿到后交给 speechPlayer 逐句合成播放。
 */

import { callAiChatCompletion, type AiChatMessage, type AiClientConfig } from '@/lib/aiClient'
import {
  type CorrectionMode,
  type SpeakingCorrection,
  type SpeakingLevel,
  type SpeakingScenario,
  type SpeakingVocab,
} from './scenarios'

/** 正文与结构化反馈的分隔标记 */
const FEEDBACK_MARKER = /#{2,}\s*FEEDBACK\s*#{0,}/i

export interface SpeakingHistoryItem {
  role: 'ai' | 'user'
  text: string
  /** AI 消息的中文译文，回放历史时一并带上 */
  zh?: string
}

export interface SpeakingTurnInput {
  scenario: SpeakingScenario
  /** 用户填写的自定义主题；非空时优先于预设场景 */
  customTopic?: string
  level: SpeakingLevel
  correction: CorrectionMode
  /** 之前的对话，按时间正序；只取最近若干轮 */
  history: SpeakingHistoryItem[]
  userText: string
}

export interface SpeakingOpeningInput {
  scenario: SpeakingScenario
  customTopic?: string
  level: SpeakingLevel
  correction: CorrectionMode
}

export interface ParsedSpeakingReply {
  /** 按句切分，便于逐句朗读与高亮 */
  sentences: string[]
  zh: string
  correction?: SpeakingCorrection
  vocab?: SpeakingVocab[]
}

const LEVEL_HINT: Record<SpeakingLevel, string> = {
  A2: 'very simple words and short sentences, present tenses mostly, slow and clear',
  B1: 'everyday vocabulary, simple connected sentences, occasional past tense',
  B2: 'natural everyday speech, some idioms, varied sentence structure',
  C1: 'natural fluent speech with richer vocabulary and nuance, still conversational',
}

/** 纠错模式决定提示词里要不要让模型挑错 */
function correctionInstruction(mode: CorrectionMode): string {
  if (mode === 'live') {
    return `- "correction": quote the learner's exact wrong phrase in "original", the fixed phrase in "better", and a short Chinese explanation in "reason". Use null when the learner's sentence has no clear grammar or word-choice error — never invent a mistake.`
  }
  if (mode === 'summary') {
    return `- "correction": always null. Corrections are collected at the end of the session, so do not correct the learner mid-conversation.`
  }
  return `- "correction": always null.`
}

export function buildSpeakingSystemPrompt(
  input: Pick<SpeakingTurnInput, 'scenario' | 'customTopic' | 'level' | 'correction'>
): string {
  const { scenario, customTopic, level, correction } = input
  const topic = customTopic?.trim()
  const sceneBlock = topic
    ? `- Topic: ${topic}
- You are: a friendly native English conversation partner suited to this topic
- Learner's level: CEFR ${level}`
    : `- Setting: ${scenario.title}
- You are: ${scenario.roleName}, the ${scenario.role}
- Learner's level: CEFR ${level}`

  return `You are playing a character in a spoken English role-play with a Chinese learner of English. Stay in character the whole time.

# Scene
${sceneBlock}

# How to reply
- Speak only English, in your character's voice.
- Keep each reply to 1-3 short sentences, roughly 10-35 words. It is read out loud by a speech engine, so it must sound natural when spoken.
- Match the learner's level: ${LEVEL_HINT[level]}.
- Always end with something easy for the learner to answer, so the conversation keeps going.
- Plain spoken text only: no markdown, no emoji, no stage directions, no parentheses, no bullet points, no quotation marks around the whole reply.
- Never mention being an AI or that this is a practice exercise.

# Output format
Every reply has exactly two parts, and the second part is NEVER optional.

Part 1 — your spoken reply, plain text, 1-3 sentences. English only.
Part 2 — on its own line, the word ###FEEDBACK###, then ONE single-line JSON object:

{"zh":"...","correction":null,"vocab":[]}

Rules for part 2:
- Always output it, on every single turn. Skipping it is an error: the Chinese translation shown to the learner lives inside this JSON, so even a reply with nothing to correct must still carry the block with "correction": null and "vocab": [].
- "zh": a natural, complete Chinese translation of part 1. Required and never empty.
- "vocab": 0-2 useful words or chunks taken from YOUR reply that a learner at this level may not know; "meaning" in Chinese. Use [] when nothing is worth listing.
${correctionInstruction(correction)}
- Valid JSON on one line, Chinese characters written directly (not \\u escapes).
- Never put Chinese into part 1, and never explain the JSON in prose.`
}

/** 历史太长会把 token 烧在上下文上，只保留最近几轮 */
const MAX_HISTORY_TURNS = 8

export function buildSpeakingMessages(input: SpeakingTurnInput): AiChatMessage[] {
  const messages: AiChatMessage[] = [{ role: 'system', content: buildSpeakingSystemPrompt(input) }]

  const recent = input.history.slice(-MAX_HISTORY_TURNS)
  for (const item of recent) {
    const text = item.text.trim()
    if (!text) continue
    if (item.role === 'user') {
      messages.push({ role: 'user', content: text })
      continue
    }
    // 模型会模仿历史里 assistant 的格式：只回放英文的话，它很快就不再输出 FEEDBACK 块，
    // 中文译文随之消失。所以历史里的 AI 回复按完整的两段式格式还原。
    messages.push({ role: 'assistant', content: formatAssistantTurn(text, item.zh) })
  }

  messages.push({ role: 'user', content: input.userText.trim() })
  return messages
}

function formatAssistantTurn(text: string, zh?: string): string {
  const meta = { zh: zh?.trim() ?? '', correction: null, vocab: [] }
  if (!meta.zh) return text
  return `${text}\n###FEEDBACK###\n${JSON.stringify(meta)}`
}

/** 部分推理模型会把思考过程以 <think>…</think> 写进 content */
function stripThinking(raw: string): string {
  return raw.replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').trim()
}

const CJK_RE = /[\u3400-\u9fff]/

/* ------------------------------------------------------------------ */
/* 解析                                                                */
/* ------------------------------------------------------------------ */

/** 尽可能从模型输出里抠出 JSON 对象，容忍 Markdown 代码块与前后杂字 */
function parseJsonLoose(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  if (!text) return null

  const candidates: string[] = [text]
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1))

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      // 继续尝试下一个候选
    }
  }
  return null
}

/**
 * 兜底：模型忘了写 ###FEEDBACK### 分隔行时，直接在整段输出里找「带 zh 字段的 JSON 对象」。
 * 返回对象与其在原文中的区间，便于把这段 JSON 从待朗读正文里剔除。
 */
function findZhJsonObject(
  raw: string
): { meta: Record<string, unknown>; start: number; end: number } | null {
  for (let start = raw.indexOf('{'); start >= 0; start = raw.indexOf('{', start + 1)) {
    let depth = 0
    let inString = false
    let escaped = false

    for (let i = start; i < raw.length; i += 1) {
      const ch = raw[i]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === '"') inString = false
        continue
      }
      if (ch === '"') {
        inString = true
        continue
      }
      if (ch === '{') {
        depth += 1
        continue
      }
      if (ch !== '}') continue

      depth -= 1
      if (depth > 0) continue

      try {
        const parsed = JSON.parse(raw.slice(start, i + 1))
        if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof (parsed as Record<string, unknown>).zh === 'string'
        ) {
          return { meta: parsed as Record<string, unknown>, start, end: i + 1 }
        }
      } catch {
        // 这一段的 JSON 不合法，换下一个 { 起点
      }
      break
    }
  }
  return null
}

/** 中文译文可能被模型放在几个不同字段名下 */
function pickChinese(meta: Record<string, unknown> | null): string {
  if (!meta) return ''
  for (const key of ['zh', 'translation', 'cn', 'chinese'] as const) {
    const value = meta[key]
    if (typeof value === 'string' && CJK_RE.test(value)) return value.trim()
  }
  return ''
}

/** 去掉朗读时会显得奇怪的 Markdown、动作提示与角色名前缀 */
export function cleanSpokenText(raw: string): string {
  return raw
    .replace(/```[a-z]*/gi, '')
    .replace(/^\s*(assistant|ai|system|[\w' ]{1,20})\s*[:：]\s*/i, (match, name: string) => {
      // 只把明显的角色名前缀去掉，避免误伤 "Sure: yes" 这类正常表达
      const lowered = String(name).toLowerCase()
      return ['assistant', 'ai', 'system'].includes(lowered) ? '' : match
    })
    .replace(/\*[^*\n]{1,60}\*/g, ' ') // *smiles*
    .replace(/[*_`#>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * 按句末标点切分；保留标点，TTS 更自然。
 * 过短的句子（如 "Sure!"）会并入下一句：每句都要发一次合成请求，
 * 碎片太多既慢又费额度，合并后语气也更连贯。
 */
const MIN_WORDS_PER_SENTENCE = 5

export function splitSentences(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  const merged: string[] = []
  let buffer = ''

  parts.forEach((part, index) => {
    buffer = buffer ? `${buffer} ${part}` : part
    if (index === parts.length - 1) {
      merged.push(buffer)
      buffer = ''
      return
    }
    const words = buffer.match(/[A-Za-z']+/g)?.length ?? 0
    if (words >= MIN_WORDS_PER_SENTENCE) {
      merged.push(buffer)
      buffer = ''
    }
  })

  if (buffer) merged.push(buffer)
  return merged
}

function toCorrection(value: unknown, userText: string): SpeakingCorrection | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  const original = typeof raw.original === 'string' ? raw.original.trim() : ''
  const better = typeof raw.better === 'string' ? raw.better.trim() : ''
  const reason = typeof raw.reason === 'string' ? raw.reason.trim() : ''
  if (!original || !better || !reason) return undefined
  if (original.toLowerCase() === better.toLowerCase()) return undefined

  // 防止模型编造用户没说过的话：original 的实词应大部分出现在用户原句里
  const words = original.toLowerCase().match(/[a-z']{2,}/g) ?? []
  if (words.length > 0) {
    const userWords = new Set(userText.toLowerCase().match(/[a-z']{2,}/g) ?? [])
    const hit = words.filter((w) => userWords.has(w)).length
    if (hit / words.length < 0.6) return undefined
  }

  return { original, better, reason }
}

function toVocab(value: unknown): SpeakingVocab[] | undefined {
  if (!Array.isArray(value)) return undefined
  const list = value
    .map((item) => {
      const raw = item as Record<string, unknown> | null
      const word = typeof raw?.word === 'string' ? raw.word.trim() : ''
      const meaning = typeof raw?.meaning === 'string' ? raw.meaning.trim() : ''
      return word && meaning ? { word, meaning } : null
    })
    .filter((v): v is SpeakingVocab => Boolean(v))
    .slice(0, 2)
  return list.length > 0 ? list : undefined
}

export function parseSpeakingReply(
  raw: string,
  options: { correction: CorrectionMode; userText: string }
): ParsedSpeakingReply {
  raw = stripThinking(raw)
  let spoken = raw
  let meta: Record<string, unknown> | null = null

  const marker = raw.match(FEEDBACK_MARKER)
  if (marker && marker.index !== undefined) {
    spoken = raw.slice(0, marker.index)
    const rest = raw.slice(marker.index + marker[0].length)
    const parsed = parseJsonLoose(rest)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      meta = parsed as Record<string, unknown>
    } else {
      const found = findZhJsonObject(rest)
      meta = found?.meta ?? null
    }
  } else {
    // 模型没按格式输出分隔行：直接把正文里的 JSON 抠出来，并从朗读内容中剔除
    const found = findZhJsonObject(raw)
    if (found) {
      meta = found.meta
      spoken = `${raw.slice(0, found.start)} ${raw.slice(found.end)}`
    }
  }

  const cleaned = cleanSpokenText(spoken)
  const sentences = splitSentences(cleaned)

  const zh = pickChinese(meta)
  const correction =
    options.correction === 'live' ? toCorrection(meta?.correction, options.userText) : undefined

  return {
    sentences,
    zh,
    correction,
    vocab: toVocab(meta?.vocab),
  }
}

/** 模型没给中文时的一次兜底翻译：只翻一句话，便宜且快 */
export async function translateReplyToChinese(
  config: AiClientConfig,
  sentences: string[],
  signal?: AbortSignal
): Promise<string> {
  const text = sentences.join(' ').trim()
  if (!text) return ''
  const raw = await callAiChatCompletion(
    { ...config, temperature: 0, maxTokens: 400 },
    [
      {
        role: 'system',
        content:
          '你是专业的英译中译者。把用户给出的英文翻译成自然、口语化的简体中文，只输出译文本身：不要解释、不要加引号、不要任何前缀，也不要保留英文原文。',
      },
      { role: 'user', content: text },
    ],
    signal
  )
  const zh = stripThinking(raw)
    .replace(/^["“'']+|["”'']+$/g, '')
    .trim()
  return CJK_RE.test(zh) ? zh : ''
}

/**
 * 根据当前场景 / 自定义主题与难度等级，动态生成第一句开场白。
 */
export async function requestSpeakingOpening(
  config: AiClientConfig,
  input: SpeakingOpeningInput,
  signal?: AbortSignal
): Promise<ParsedSpeakingReply> {
  const topic = input.customTopic?.trim()
  const openingPrompt = topic
    ? `The conversation about "${topic}" has just begun. Greet the learner naturally in English and start the conversation with 1-2 short spoken sentences matched to CEFR ${input.level}, ending with an easy question.`
    : `The role-play scene "${input.scenario.title}" has just begun. Greet the learner naturally in character as ${input.scenario.roleName} (${input.scenario.role}) with 1-2 short spoken sentences matched to CEFR ${input.level}, ending with an easy opening question.`

  const messages: AiChatMessage[] = [
    { role: 'system', content: buildSpeakingSystemPrompt({ ...input, correction: 'off' }) },
    { role: 'user', content: openingPrompt },
  ]
  const raw = await callAiChatCompletion(
    { ...config, temperature: 0.85, maxTokens: Math.min(1024, Math.max(400, config.maxTokens ?? 600)) },
    messages,
    signal
  )
  const parsed = parseSpeakingReply(raw, { correction: 'off', userText: '' })

  if (parsed.sentences.length === 0) {
    throw new Error('模型没有返回可用的开场白')
  }
  return parsed
}

/**
 * 让模型生成这一轮回复。
 * temperature 固定偏高一点让口语更自然，maxTokens 只留够一轮对话的量。
 */
export async function requestSpeakingTurn(
  config: AiClientConfig,
  input: SpeakingTurnInput,
  signal?: AbortSignal
): Promise<ParsedSpeakingReply> {
  const messages = buildSpeakingMessages(input)
  const raw = await callAiChatCompletion(
    { ...config, temperature: 0.8, maxTokens: Math.min(1536, Math.max(400, config.maxTokens ?? 700)) },
    messages,
    signal
  )
  const parsed = parseSpeakingReply(raw, { correction: input.correction, userText: input.userText })

  if (parsed.sentences.length === 0) {
    throw new Error('模型没有返回可朗读的内容，请重试或换一个对话模型')
  }
  return parsed
}
