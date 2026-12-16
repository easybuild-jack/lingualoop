/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import type { DictUnit, DictUnitCatalog, WordEtymology, WordExample, WordItem } from '@/types'
import { splitIntoSyllables, isUsableSyllableSplit } from '@/lib/syllables'
import { mergePosList } from '@/lib/wordDisplay'
import { buildWordId } from '@/lib/wordId'

/** 导入时由用户提供的字段，填了就跳过对应的自动推导 */
export interface WordEnrichOverrides {
  meaning?: string
  phonetic?: string
  syllables?: string[]
  etymology?: WordEtymology
  silentIndices?: number[]
  unitId?: string
}

export interface RawDictEntry {
  name: string
  /** 语义单元 ID (基础词汇带，如 "base_animals")；其他词库缺省 */
  unitId?: string
  trans?: string[]
  usphone?: string
  ukphone?: string
  phone?: string
  translation?: string
  /** 人工校订过的音节拆分与构词法，只有基础词汇这类精编词表会带，缺省时走自动推导 */
  syllables?: string[]
  /** 与 syllables 一一对应的美音 / 英音音节 IPA */
  syllablePhonesUs?: string[]
  syllablePhonesUk?: string[]
  etymology?: WordEtymology
  silentIndices?: number[]
  examples?: WordExample[]
  phrases?: { en: string; cn: string }[]
}

/** 官方词库静态 JSON 版本号：更新词库音节/音标数据后递增，强制浏览器与 CDN 失效旧缓存 */
export const OFFICIAL_DICT_DATA_VERSION = '20261214-3'

function withDictVersion(path: string): string {
  return `${path}?v=${OFFICIAL_DICT_DATA_VERSION}`
}

// 官方内置大词库文件映射关系
export const OFFICIAL_BOOK_FILE_MAP: Record<string, { path: string; totalWords: number; name: string }> = {
  'book_basewords': { path: '/dicts/basewords.json', totalWords: 4427, name: '基础词库' },
  'book_cet4': { path: '/dicts/CET_4_6.json', totalWords: 5851, name: '四六级词库' },
  'book_kaoyan': { path: '/dicts/kaoyan.json', totalWords: 6705, name: '考研英语 2025 高频词' },
  'book_ielts': { path: '/dicts/essential4000.json', totalWords: 3600, name: '核心高频 4000 词' },
  'book_coder': { path: '/dicts/it-words.json', totalWords: 3824, name: '程序员词库' },
}

/**
 * 带语义单元目录的词库：单元不再按固定词数切片，而是由 unitId 归类而成。
 * 没有登记在这里的词库走「每 unitSize 个词一章」的老逻辑。
 */
export const OFFICIAL_BOOK_UNITS_FILE_MAP: Record<string, string> = {
  'book_basewords': '/dicts/basewords.units.json',
  'book_cet4': '/dicts/cet4.units.json',
  'book_kaoyan': '/dicts/kaoyan.units.json',
  'book_ielts': '/dicts/essential4000.units.json',
  'book_coder': '/dicts/it-words.units.json',
}

/** 没有语义目录的词库也需要稳定单元 ID，供进度表关联。 */
export function buildFixedUnitId(bookId: string, unitIndex: number): string {
  return `${bookId}_unit_${Math.max(0, unitIndex)}`
}

function formatPhonetic(rawPhone?: string): string | undefined {
  if (!rawPhone) return undefined
  const cleaned = rawPhone.replace(/^\/+|\/+$/g, '').trim()
  return cleaned ? `/${cleaned}/` : undefined
}

export interface LocalLexiconEntry {
  trans: string[]
  usphone?: string
  ukphone?: string
  syllables?: string[]
  syllablePhonesUs?: string[]
  syllablePhonesUk?: string[]
  silentIndices?: number[]
}

class DictionaryLoader {
  private localLexiconMap: Map<string, LocalLexiconEntry> = new Map()
  private bookJsonCache: Map<string, RawDictEntry[]> = new Map()
  private bookUnitsCache: Map<string, DictUnit[]> = new Map()
  private bookUnitEntriesCache: Map<string, Map<string, RawDictEntry[]>> = new Map()
  private bookUnitWordIdsCache: Map<string, Record<string, string[]>> = new Map()
  private inFlightBookFetches: Map<string, Promise<RawDictEntry[]>> = new Map()
  private inFlightUnitsFetches: Map<string, Promise<DictUnit[]>> = new Map()
  private inFlightLexiconInit: Promise<void> | null = null
  private isIndexInitialized = false

  public clearCache() {
    this.bookJsonCache.clear()
    this.bookUnitsCache.clear()
    this.bookUnitEntriesCache.clear()
    this.bookUnitWordIdsCache.clear()
    this.inFlightBookFetches.clear()
    this.inFlightUnitsFetches.clear()
  }

  /**
   * 加载词库的语义单元目录（仅登记在 OFFICIAL_BOOK_UNITS_FILE_MAP 的词库有）。
   * 没有目录的词库返回空数组，调用方据此回退到固定词数切片。
   */
  public async loadBookUnits(bookId: string): Promise<DictUnit[]> {
    const unitsPath = OFFICIAL_BOOK_UNITS_FILE_MAP[bookId]
    if (!unitsPath) return []

    const cached = this.bookUnitsCache.get(bookId)
    if (cached) return cached
    if (typeof window === 'undefined') return []

    const inFlight = this.inFlightUnitsFetches.get(bookId)
    if (inFlight) return inFlight

    const fetchPromise = (async () => {
      try {
        const res = await fetch(unitsPath)
        if (!res.ok) return []
        const catalog: DictUnitCatalog = await res.json()
        const units = Array.isArray(catalog?.units)
          ? [...catalog.units].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          : []
        if (units.length) this.bookUnitsCache.set(bookId, units)
        return units
      } catch (err) {
        console.error('Failed to load book units file:', unitsPath, err)
        return []
      } finally {
        this.inFlightUnitsFetches.delete(bookId)
      }
    })()

    this.inFlightUnitsFetches.set(bookId, fetchPromise)
    return fetchPromise
  }

  /** 已经加载过的单元目录（同步读取，供渲染使用，未加载时返回 null） */
  public getCachedBookUnits(bookId: string): DictUnit[] | null {
    return this.bookUnitsCache.get(bookId) || null
  }

  /**
   * 词库的单元总数：有语义单元目录时取目录长度，否则返回 0（表示按词数切片）
   */
  public async getBookUnitCount(bookId: string): Promise<number> {
    const units = await this.loadBookUnits(bookId)
    return units.length
  }

  /**
   * 预热初始化全部内置词库索引（涵盖基础词库、四六级、考研、雅思与程序员词库），
   * 并复用 bookJsonCache 避免重复下载。
   */
  public async ensureLexiconIndex() {
    if (this.isIndexInitialized || typeof window === 'undefined') return
    if (this.inFlightLexiconInit) return this.inFlightLexiconInit

    this.inFlightLexiconInit = (async () => {
      try {
        const entries = Object.entries(OFFICIAL_BOOK_FILE_MAP)
        const results = await Promise.all(
          entries.map(async ([bookId, config]) => {
            const cached = this.bookJsonCache.get(config.path)
            if (cached) return cached
            try {
              const res = await fetch(withDictVersion(config.path))
              if (!res.ok) return [] as RawDictEntry[]
              const data: RawDictEntry[] = await res.json()
              if (Array.isArray(data)) {
                this.bookJsonCache.set(config.path, data)
                return data
              }
            } catch {
              // 单个词库拉取失败不影响其余内置词库建立索引
            }
            return [] as RawDictEntry[]
          })
        )

        for (const dictData of results) {
          for (const item of dictData) {
            if (!item.name) continue
            const key = item.name.trim().toLowerCase()
            if (!key) continue
            const rawTrans = (item.trans || (item.translation ? [item.translation] : []))
              .map((t) => t.trim())
              .filter(Boolean)
            const usphone = formatPhonetic(item.usphone) || formatPhonetic(item.phone)
            const ukphone = formatPhonetic(item.ukphone) || formatPhonetic(item.phone)
            const validSyllables =
              item.syllables && isUsableSyllableSplit(item.name, item.syllables)
                ? item.syllables
                : undefined
            const validPhonesUs =
              validSyllables &&
              Array.isArray(item.syllablePhonesUs) &&
              item.syllablePhonesUs.length === validSyllables.length
                ? item.syllablePhonesUs
                : undefined
            const validPhonesUk =
              validSyllables &&
              Array.isArray(item.syllablePhonesUk) &&
              item.syllablePhonesUk.length === validSyllables.length
                ? item.syllablePhonesUk
                : undefined

            const existing = this.localLexiconMap.get(key)
            if (!existing) {
              this.localLexiconMap.set(key, {
                trans: Array.from(new Set(rawTrans)),
                usphone,
                ukphone,
                syllables: validSyllables,
                syllablePhonesUs: validPhonesUs,
                syllablePhonesUk: validPhonesUk,
                silentIndices: item.silentIndices,
              })
            } else {
              // 按小写词形去重，已存在词条时补全缺失音标、音节 IPA 并去重合并释义
              if (!existing.usphone && usphone) existing.usphone = usphone
              if (!existing.ukphone && ukphone) existing.ukphone = ukphone
              if (!existing.syllablePhonesUs && validSyllables && validPhonesUs) {
                existing.syllables = validSyllables
                existing.syllablePhonesUs = validPhonesUs
                if (validPhonesUk) existing.syllablePhonesUk = validPhonesUk
              } else if (!existing.syllables && validSyllables) {
                existing.syllables = validSyllables
              }
              if (!existing.silentIndices && item.silentIndices?.length) {
                existing.silentIndices = item.silentIndices
              }
              if (rawTrans.length > 0) {
                existing.trans = Array.from(new Set([...existing.trans, ...rawTrans]))
              }
            }
          }
        }

        this.isIndexInitialized = true
      } catch (err) {
        console.warn('Failed to preheat lexicon index:', err)
      } finally {
        this.inFlightLexiconInit = null
      }
    })()

    return this.inFlightLexiconInit
  }

  /**
   * 解析中文释义字符串，提取词性 (pos) 与释义列表
   */
  public parsePosAndMeans(rawTrans: string[] | string): { pos: 'n.' | 'v.' | 'adj.' | 'adv.' | 'prep.' | 'conj.' | 'other'; means: string[] }[] {
    const lines = Array.isArray(rawTrans) ? rawTrans : [rawTrans]
    const result: { pos: any; means: string[] }[] = []

    for (const line of lines) {
      if (!line) continue
      const match = line.match(/^(n\.|v\.|vt\.|vi\.|adj\.|adv\.|prep\.|conj\.|art\.|pron\.)\s*(.*)$/i)
      if (match) {
        let posTag: any = match[1].toLowerCase()
        if (posTag === 'vt.' || posTag === 'vi.') posTag = 'v.'
        const content = match[2].trim()
        const means = content.split(/[；;、,，]/).map((m) => m.trim()).filter(Boolean)
        result.push({
          pos: ['n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.'].includes(posTag) ? posTag : 'other',
          means: means.length > 0 ? means : [content || '常用释义'],
        })
      } else {
        const means = line.split(/[；;、,，]/).map((m) => m.trim()).filter(Boolean)
        result.push({
          pos: 'other',
          means: means.length > 0 ? means : [line],
        })
      }
    }

    return result.length > 0 ? mergePosList(result) : [{ pos: 'other', means: ['核心词义'] }]
  }

  /**
   * 在线查词兜底接口（查不到时由外部免费词典 API 补全）
   */
  private async fetchOnlineWordInfo(word: string): Promise<{ trans: string[]; usphone?: string; ukphone?: string } | null> {
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`)
      if (!res.ok) return null
      const data = await res.json()
      if (!Array.isArray(data) || !data[0]) return null

      const first = data[0]
      const trans: string[] = []
      let usphone: string | undefined
      let ukphone: string | undefined

      if (first.phonetics && Array.isArray(first.phonetics)) {
        for (const p of first.phonetics) {
          if (p.text) {
            if (p.audio && p.audio.includes('-us.')) usphone = formatPhonetic(p.text)
            else if (p.audio && p.audio.includes('-uk.')) ukphone = formatPhonetic(p.text)
            else if (!usphone) usphone = formatPhonetic(p.text)
          }
        }
      }

      if (first.meanings && Array.isArray(first.meanings)) {
        for (const m of first.meanings) {
          const partOfSpeech = m.partOfSpeech ? `${m.partOfSpeech}.` : 'def.'
          if (m.definitions && m.definitions[0]?.definition) {
            trans.push(`${partOfSpeech} ${m.definitions[0].definition}`)
          }
        }
      }

      return {
        trans: trans.length ? trans : ['核心词义'],
        usphone,
        ukphone,
      }
    } catch {
      return null
    }
  }

  /**
   * 同步查询本地词典索引中的完整基础词条（含美音、英音与中文释义，严格精确匹配词形）
   */
  public getLocalLexiconEntrySync(word: string): LocalLexiconEntry | undefined {
    const clean = word.replace(/[^a-zA-Z'-]/g, '').toLowerCase()
    if (!clean) return undefined
    return this.localLexiconMap.get(clean)
  }

  /**
   * 同步查询本地词典索引中的单词音标（不含斜杠），用于阅读文章快速批量补全音标
   */
  public getLocalPhoneticSync(word: string): string {
    const clean = word.replace(/[^a-zA-Z'-]/g, '').toLowerCase()
    if (!clean) return ''
    const tryWord = (w: string) => {
      const entry = this.localLexiconMap.get(w)
      const phone = entry?.usphone || entry?.ukphone || ''
      return phone.replace(/^\/+|\/+$/g, '').trim()
    }
    const direct = tryWord(clean)
    if (direct) return direct
    // 简单词尾还原匹配
    if (clean.endsWith('s') && clean.length > 3) {
      const stem = tryWord(clean.slice(0, -1)) || (clean.endsWith('es') ? tryWord(clean.slice(0, -2)) : '')
      if (stem) return stem
    }
    if (clean.endsWith('ed') && clean.length > 4) {
      const stem = tryWord(clean.slice(0, -2)) || tryWord(clean.slice(0, -1))
      if (stem) return stem
    }
    if (clean.endsWith('ing') && clean.length > 5) {
      const stem = tryWord(clean.slice(0, -3)) || tryWord(`${clean.slice(0, -3)}e`)
      if (stem) return stem
    }
    return ''
  }

  /**
   * 核心三级自动补全函数 (Enrich Word)
   * 自动为单词填充音标、词性、中文释义、音节切分与构词法拆解
   *
   * overrides 里的每一项都是「用户填了就不再自动推导」，导入模板的选填列直接对应到这里。
   */
  public async enrichWord(name: string, overrides: WordEnrichOverrides = {}): Promise<WordItem> {
    const {
      meaning: customMeaning,
      phonetic: customPhonetic,
      syllables: customSyllables,
      etymology: customEtymology,
      silentIndices: customSilentIndices,
      unitId: customUnitId,
    } = overrides

    const cleanName = name.trim()
    const lowerName = cleanName.toLowerCase()
    const wordId = buildWordId(cleanName)

    await this.ensureLexiconIndex()

    let transList: string[] = customMeaning ? [customMeaning] : []
    let usPhone = customPhonetic
    let ukPhone = customPhonetic

    // 1. 本地词库精确匹配 (Local Match)：复用释义、整词音标，以及官方已对齐的语音音节与逐音节 IPA
    const localMatch = this.localLexiconMap.get(lowerName)
    if (localMatch) {
      if (!customMeaning && localMatch.trans.length) transList = localMatch.trans
      if (!customPhonetic) {
        usPhone = localMatch.usphone || `/ ${lowerName} /`
        ukPhone = localMatch.ukphone || localMatch.usphone || `/ ${lowerName} /`
      }
    }

    // 2. 本地未命中时，尝试在线补全 (Online Match)
    if ((!transList.length || transList[0] === '用户导入释义') && !customMeaning) {
      const onlineInfo = await this.fetchOnlineWordInfo(cleanName)
      if (onlineInfo) {
        transList = onlineInfo.trans
        if (!usPhone) usPhone = onlineInfo.usphone
        if (!ukPhone) ukPhone = onlineInfo.ukphone
      }
    }

    // 3. 兜底处理
    if (!transList.length) transList = ['核心词义']
    if (!usPhone) usPhone = `/ ${lowerName} /`
    if (!ukPhone) ukPhone = `/ ${lowerName} /`

    // 4. 音节与音节 IPA：人工拆解优先，未指定时优先继承官方 10,577 词索引中的语音音节与 IPA
    const useLocalSyllables =
      !customSyllables?.length &&
      localMatch?.syllables &&
      isUsableSyllableSplit(cleanName, localMatch.syllables)
    const syllables = customSyllables?.length
      ? customSyllables
      : useLocalSyllables
        ? localMatch!.syllables!
        : splitIntoSyllables(cleanName)
    const syllablePhonesUs =
      useLocalSyllables && localMatch?.syllablePhonesUs?.length === syllables.length
        ? localMatch.syllablePhonesUs
        : undefined
    const syllablePhonesUk =
      useLocalSyllables && localMatch?.syllablePhonesUk?.length === syllables.length
        ? localMatch.syllablePhonesUk
        : undefined
    const etymology = customEtymology ?? undefined
    const silentIndices: number[] | undefined = customSilentIndices ?? localMatch?.silentIndices

    const posList = this.parsePosAndMeans(transList)

    return {
      id: wordId,
      name: cleanName,
      unitId: customUnitId,
      syllables,
      syllablePhonesUs,
      syllablePhonesUk,
      phoneticUs: usPhone,
      phoneticUk: ukPhone,
      posList,
      etymology,
      silentIndices,
    }
  }

  /** 拉取并缓存官方词库的原始词条数组 */
  private async fetchBookRawWords(bookId: string): Promise<RawDictEntry[]> {
    const config = OFFICIAL_BOOK_FILE_MAP[bookId] || OFFICIAL_BOOK_FILE_MAP['book_cet4']
    if (!config) return []

    const cached = this.bookJsonCache.get(config.path)
    if (cached) return cached
    if (typeof window === 'undefined') return []

    const inFlight = this.inFlightBookFetches.get(config.path)
    if (inFlight) return inFlight

    const fetchPromise = (async () => {
      try {
        const res = await fetch(withDictVersion(config.path))
        if (!res.ok) return []
        const data: RawDictEntry[] = await res.json()
        if (Array.isArray(data)) {
          this.bookJsonCache.set(config.path, data)
          // 预建语义单元索引，避免每次切换单元都全量 filter 数千词
          const unitMap = new Map<string, RawDictEntry[]>()
          for (const entry of data) {
            if (entry.unitId) {
              const list = unitMap.get(entry.unitId)
              if (list) list.push(entry)
              else unitMap.set(entry.unitId, [entry])
            }
          }
          this.bookUnitEntriesCache.set(bookId, unitMap)
          return data
        }
        return []
      } catch (err) {
        console.error('Failed to load book json file:', config.path, err)
        return []
      } finally {
        this.inFlightBookFetches.delete(config.path)
      }
    })()

    this.inFlightBookFetches.set(config.path, fetchPromise)
    return fetchPromise
  }

  /**
   * 把一条原始词条转成标准 WordItem（不含用户在 IndexedDB 里的覆盖）
   */
  public buildWordItemFromEntry(entry: RawDictEntry): WordItem {
    const name = entry.name || ''
    const rawTrans = entry.trans || (entry.translation ? [entry.translation] : ['核心词义'])
    const rawUs = formatPhonetic(entry.usphone) || formatPhonetic(entry.phone)
    const rawUk = formatPhonetic(entry.ukphone) || formatPhonetic(entry.phone) || rawUs
    const usphone = rawUs || `/ ${name.toLowerCase()} /`
    const ukphone = rawUk || usphone

    // 词表自带的拆解优先，但音节仍要过一遍校验：拼不回原词的分段会让学习卡高亮错位
    const curatedSyllables = entry.syllables
    const syllables =
      curatedSyllables && isUsableSyllableSplit(name, curatedSyllables)
        ? curatedSyllables
        : splitIntoSyllables(name)

    const validPhonesUs =
      Array.isArray(entry.syllablePhonesUs) && entry.syllablePhonesUs.length === syllables.length
        ? entry.syllablePhonesUs
        : undefined
    const validPhonesUk =
      Array.isArray(entry.syllablePhonesUk) && entry.syllablePhonesUk.length === syllables.length
        ? entry.syllablePhonesUk
        : undefined

    return {
      id: buildWordId(name),
      name,
      unitId: entry.unitId,
      syllables,
      syllablePhonesUs: validPhonesUs,
      syllablePhonesUk: validPhonesUk,
      phoneticUs: usphone,
      phoneticUk: ukphone,
      posList: this.parsePosAndMeans(rawTrans),
      etymology: entry.etymology,
      silentIndices: entry.silentIndices,
      examples: entry.examples,
      phrases: entry.phrases,
    }
  }

  /**
   * 加载词库中某个单元的单词。
   *
   * - 登记了语义单元目录的词库（如基础词汇）：一个单元 = 该 unitId 下的全部单词，
   *   与 unitSize 无关；unitIndex 越界会钳到最后一个单元，避免旧进度读出空单元。
   * - 其他词库：维持「第 unitIndex 个 unitSize 词的切片」。
   */
  public async loadBookUnitWords(bookId: string, unitIndex: number, unitSize: number = 20): Promise<WordItem[]> {
    const allRawWords = await this.fetchBookRawWords(bookId)
    if (!allRawWords.length) return []

    const units = await this.loadBookUnits(bookId)
    let rawSlice: RawDictEntry[]

    if (units.length) {
      const safeIndex = Math.min(Math.max(0, unitIndex), units.length - 1)
      const targetUnitId = units[safeIndex].id
      const unitMap = this.bookUnitEntriesCache.get(bookId)
      rawSlice = unitMap?.get(targetUnitId) || allRawWords.filter((entry) => entry.unitId === targetUnitId)
    } else {
      const startIndex = Math.max(0, unitIndex) * unitSize
      rawSlice = allRawWords.slice(startIndex, startIndex + unitSize)
    }

    return rawSlice.map((entry) => this.buildWordItemFromEntry(entry))
  }

  /**
   * 加载官方词库的全部原始词条数据（带内存缓存）
   */
  public async loadAllBookRawWords(bookId: string): Promise<RawDictEntry[]> {
    return this.fetchBookRawWords(bookId)
  }

  /**
   * 返回当前词库定义下每个单元的准确成员 ID，用于校准内容变更后的历史进度。
   */
  public async loadBookUnitWordIds(bookId: string, unitSize: number = 20): Promise<Record<string, string[]>> {
    const cacheKey = `${bookId}_${unitSize}`
    const cached = this.bookUnitWordIdsCache.get(cacheKey)
    if (cached) return cached

    const allRawWords = await this.fetchBookRawWords(bookId)
    if (!allRawWords.length) return {}

    const units = await this.loadBookUnits(bookId)
    if (units.length) {
      const result = Object.fromEntries(units.map((unit) => [unit.id, [] as string[]]))
      for (const entry of allRawWords) {
        if (entry.unitId && result[entry.unitId]) {
          // 直接通过 buildWordId 提取 ID，耗时从数百毫秒降至 <1 毫秒
          result[entry.unitId].push(buildWordId(entry.name || ''))
        }
      }
      this.bookUnitWordIdsCache.set(cacheKey, result)
      return result
    }

    const result: Record<string, string[]> = {}
    for (let start = 0; start < allRawWords.length; start += unitSize) {
      const unitIndex = Math.floor(start / unitSize)
      result[buildFixedUnitId(bookId, unitIndex)] = allRawWords
        .slice(start, start + unitSize)
        .map((entry) => buildWordId(entry.name || ''))
    }
    this.bookUnitWordIdsCache.set(cacheKey, result)
    return result
  }

  /**
   * 将单个 RawDictEntry 转换为带有音节、发音、构词法的标准 WordItem
   */
  public async convertRawEntryToWordItem(entry: RawDictEntry): Promise<WordItem> {
    return this.buildWordItemFromEntry(entry)
  }

  /**
   * 动态读取官方词库 JSON 文件的实际单词总量
   */
  public async getBookTotalWords(bookId: string): Promise<number> {
    const config = OFFICIAL_BOOK_FILE_MAP[bookId]
    if (!config) return 0
    const allRawWords = await this.fetchBookRawWords(bookId)
    return allRawWords.length || config.totalWords
  }
}

export const dictionaryLoader = new DictionaryLoader()
