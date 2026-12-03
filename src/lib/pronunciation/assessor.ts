import { dictionaryLoader } from '@/core/dictionaryLoader'
import { tokenizePhoneticVariants } from '@/lib/phoneticChallenge'

export type PronunciationGrade = 'excellent' | 'good' | 'fair' | 'retry'

export interface PronunciationAssessmentInput {
  targetWord: string
  targetPhoneticUs?: string
  targetPhoneticUk?: string
  recognizedText: string
  /** 录音峰值音量 0~1（豆包 WAV 录音时提供） */
  audioPeak?: number
  /** 录音时长 ms（豆包 WAV 录音时提供） */
  durationMs?: number
  engine: 'doubao' | 'browser'
}

export interface PronunciationAssessmentResult {
  score: number
  grade: PronunciationGrade
  feedback: string
  recognizedWord: string
  recognizedPhonetic?: string
  targetPhonetic?: string
  isHomophoneMatch?: boolean
  engine: 'doubao' | 'browser'
}

/** 预留统一评测引擎接口，后续可无缝接入 Azure Speech / 讯飞 ISE 音素级评测 */
export interface PronunciationAssessor {
  readonly id: string
  assess(input: PronunciationAssessmentInput): Promise<PronunciationAssessmentResult>
}

function levenshtein<T>(a: T[], b: T[]): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m

  const prev = new Array<number>(n + 1)
  const curr = new Array<number>(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j

  for (let i = 1; i <= m; i++) {
    curr[0] = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]
  }
  return prev[n]
}

function normalizedSimilarity<T>(a: T[], b: T[]): number {
  const maxLen = Math.max(a.length, b.length)
  if (maxLen === 0) return 1
  return Math.max(0, 1 - levenshtein(a, b) / maxLen)
}

function extractEnglishTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z'\-\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^['-]+|['-]+$/g, ''))
    .filter(Boolean)
}

function pickBestRecognizedToken(recognizedText: string, targetWord: string): string {
  const tokens = extractEnglishTokens(recognizedText)
  if (tokens.length === 0) return ''
  const target = targetWord.trim().toLowerCase()
  if (tokens.includes(target)) return target

  // 如果 ASR 返回了多个词（如 "a discover"），挑选与目标词最接近的词元
  let best = tokens[0]
  let bestSim = -1
  for (const tok of tokens) {
    const sim = normalizedSimilarity(tok.split(''), target.split(''))
    if (sim > bestSim) {
      bestSim = sim
      best = tok
    }
  }
  return best
}

function computeBestPhonemeSimilarity(
  targetPhonetics: (string | undefined)[],
  recognizedPhonetics: (string | undefined)[]
): number | null {
  const targetVariants = targetPhonetics.flatMap((p) => tokenizePhoneticVariants(p))
  const recVariants = recognizedPhonetics.flatMap((p) => tokenizePhoneticVariants(p))
  if (targetVariants.length === 0 || recVariants.length === 0) return null

  let best = 0
  for (const tv of targetVariants) {
    for (const rv of recVariants) {
      const sim = normalizedSimilarity(tv, rv)
      if (sim > best) best = sim
    }
  }
  return best
}

function gradeFromScore(score: number): PronunciationGrade {
  if (score >= 90) return 'excellent'
  if (score >= 75) return 'good'
  if (score >= 55) return 'fair'
  return 'retry'
}

/**
 * 路线 A 发音评分核心算法：
 * 1. 精确命中目标词：结合清晰度给 92~100 分；
 * 2. 同音词校验（如 write/right、sea/see）：查本地词库音标，音素完全一致判 95 分；
 * 3. 近音词（如 ship/sheep、thin/sin）：按音素编辑距离 + 拼写相似度综合评分，并附带音标差异对比。
 */
export function scoreWordPronunciation(
  input: PronunciationAssessmentInput
): PronunciationAssessmentResult {
  const target = input.targetWord.trim().toLowerCase()
  const targetPhonetic = input.targetPhoneticUs || input.targetPhoneticUk
  const recognizedWord = pickBestRecognizedToken(input.recognizedText, target)

  if (!recognizedWord) {
    return {
      score: 0,
      grade: 'retry',
      feedback: '未识别到清晰的英文发音，请靠近麦克风重试',
      recognizedWord: '',
      targetPhonetic,
      engine: input.engine,
    }
  }

  // 1. 完全命中目标单词
  if (recognizedWord === target) {
    let clarityScore = 96
    if (typeof input.audioPeak === 'number') {
      if (input.audioPeak >= 0.15) clarityScore = 98
      else if (input.audioPeak >= 0.06) clarityScore = 95
      else clarityScore = 92
    }
    return {
      score: clarityScore,
      grade: 'excellent',
      feedback: '发音清晰准确，很棒！',
      recognizedWord,
      recognizedPhonetic: targetPhonetic,
      targetPhonetic,
      engine: input.engine,
    }
  }

  // 2. 查本地 5 大内置词库获取识别词音标，检查是否为同音词或近音词
  const recEntry = dictionaryLoader.getLocalLexiconEntrySync(recognizedWord)
  const recognizedPhonetic = recEntry?.usphone || recEntry?.ukphone

  const phonemeSim = computeBestPhonemeSimilarity(
    [input.targetPhoneticUs, input.targetPhoneticUk],
    [recEntry?.usphone, recEntry?.ukphone]
  )

  // 同音词（如 write vs right，音素完全一致）直接判高分
  if (phonemeSim !== null && phonemeSim >= 0.999) {
    return {
      score: 95,
      grade: 'excellent',
      feedback: '发音准确（同音词已通过校验）',
      recognizedWord,
      recognizedPhonetic,
      targetPhonetic,
      isHomophoneMatch: true,
      engine: input.engine,
    }
  }

  // 3. 近音词综合相似度评分（最高 86 分，与精确命中拉开区分度）
  const textSim = normalizedSimilarity(target.split(''), recognizedWord.split(''))
  const combinedSim = phonemeSim !== null ? phonemeSim * 0.75 + textSim * 0.25 : textSim
  const rawScore = Math.round(combinedSim * 86)
  const score = Math.max(20, Math.min(86, rawScore))
  const grade = gradeFromScore(score)

  let feedback = '发音偏差较大，建议先听原声再跟读一次'
  if (grade === 'good') {
    feedback = '整体接近，注意个别元音或尾音细节'
  } else if (grade === 'fair') {
    feedback = '部分音素不够清晰，可对比原声再读一遍'
  }

  return {
    score,
    grade,
    feedback,
    recognizedWord,
    recognizedPhonetic,
    targetPhonetic,
    engine: input.engine,
  }
}

export const asrPronunciationAssessor: PronunciationAssessor = {
  id: 'asr-phoneme-v1',
  async assess(input) {
    await dictionaryLoader.ensureLexiconIndex()
    return scoreWordPronunciation(input)
  },
}

