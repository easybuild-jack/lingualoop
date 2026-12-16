/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

/**
 * 离线批量为官方词库生成「语音音节 + 美/英逐音节 IPA」对齐数据（DeepSeek API）
 *
 * 特性：
 * - 支持按单本词库（默认 basewords.json）或全部 5 本词库（--all）去重批处理
 * - 断点续传：结果实时写入 scripts/master-syllables.json，随时可中断续跑
 * - 强校验：自动校验拼写还原、音节与音标数组等长、非法字符过滤，失败项自动重试并记入 failed 日志
 * - 安全两阶段：默认只写入中间主表 scripts/master-syllables.json；加 --apply 才回填到 public/dicts/*.json
 *
 * 用法示例：
 *   1. 先试跑 30 个词抽检质量：
 *      node scripts/build-syllable-phones.mjs --book=basewords.json --limit=30
 *   2. 跑完基础词库全量（约 3,000+ 多音节词）：
 *      node scripts/build-syllable-phones.mjs --book=basewords.json
 *   3. 跑完 5 本官方词库全部去重单词：
 *      node scripts/build-syllable-phones.mjs --all
 *   4. 把主表结果回填到对应词库 JSON：
 *      node scripts/build-syllable-phones.mjs --book=basewords.json --apply
 *      node scripts/build-syllable-phones.mjs --all --apply
 */
import fs from 'node:fs'
import path from 'node:path'

const ALL_DICT_FILES = [
  'basewords.json',
  'essential4000.json',
  'CET_4_6.json',
  'kaoyan.json',
  'it-words.json',
]

const MASTER_PATH = path.resolve(process.cwd(), 'scripts/master-syllables.json')
const FAILED_PATH = path.resolve(process.cwd(), 'scripts/master-syllables-failed.json')

const SYSTEM_PROMPT = `你是专业的英语自然拼读（Phonics）与语音学（IPA）数据标注引擎。
你的任务是把一批英文单词，严格按照【语音音节（怎么读就怎么切，不迁就词根词缀）】切分，并为每个音节标注一一对应的美音 IPA（us）和英音 IPA（uk）。

核心规则（必须严格遵守）：
1. syllables 拼接后必须与原单词拼写完全一致（忽略大小写，如 discover -> ["di", "sco", "ver"]）。
2. 优先按发音对齐切分（最大声母原则 V-CV / 常见词首辅音簇归后）：
   - discover (/dɪˈskʌvər/) -> syllables: ["di", "sco", "ver"], us: ["dɪ", "ˈskʌ", "vər"], uk: ["dɪ", "ˈskʌ", "və"]
   - beautiful (/ˈbjuːtɪfəl/) -> syllables: ["beau", "ti", "ful"], us: ["ˈbjuː", "tɪ", "fəl"], uk: ["ˈbjuː", "tɪ", "fəl"]
   - developer (/dɪˈveləpər/) -> syllables: ["de", "ve", "lo", "per"], us: ["dɪ", "ˈve", "lə", "pər"], uk: ["dɪ", "ˈve", "lə", "pə"]
   - education (/ˌedʒuˈkeɪʃən/) -> syllables: ["e", "du", "ca", "tion"], us: ["ˌe", "dʒu", "ˈkeɪ", "ʃən"], uk: ["ˌe", "dʒu", "ˈkeɪ", "ʃən"]
   - orange (/ˈɔːrɪndʒ/) -> syllables: ["o", "range"], us: ["ˈɔː", "rɪndʒ"], uk: ["ˈɒ", "rɪndʒ"]
3. us 和 uk 数组长度必须与 syllables 严格一致，每项为标准 IPA，不带斜杠 /，保留重音符号 ˈ / ˌ，不要含括号 (r)（美音直接写 r，英音省略词尾不卷舌的 r）。
4. 严格避免以下两类音标错配：
   - 双写辅音（如 hap-py、din-ner、bet-ter、traf-fic）：前一个辅音为哑音不发音，唯一辅音音素必须归后（happy -> ["ˈhæ", "pi"]，dinner -> ["ˈdɪ", "nər"] / ["ˈdɪ", "nə"]，严禁 ["ˈhæp", "i"] 或 ["ˈhæp", "pi"]；真实双发复合词如 room-mate 除外）。
   - 含哑音或非法词首辅音簇（如 of-ten、lis-ten）：按 VC-CV 切分以锁住前一个短元音，且严禁在相邻音节重复同一个辅音音素（often -> ["of", "ten"], us: ["ˈɔːf", "ən"], uk: ["ˈɒf", "ən"]，严禁 ["ˈɔːf", "fn"]）。
5. 如果单词本身是单音节词（如 black, cat, book, light），输出 syllables: ["word"]，us: ["..."]，uk: ["..."]（长度均为 1）。
6. 严格只输出一个 JSON 对象，格式为：
{
  "items": [
    {
      "name": "discover",
      "syllables": ["di", "sco", "ver"],
      "us": ["dɪ", "ˈskʌ", "vər"],
      "uk": ["dɪ", "ˈskʌ", "və"]
    }
  ]
}
不要输出任何解释或 Markdown 之外的内容。`

function parseArgs() {
  const args = process.argv.slice(2)
  const opts = {
    all: false,
    book: 'basewords.json',
    limit: Infinity,
    batchSize: 25,
    concurrency: 3,
    apply: false,
  }
  for (const arg of args) {
    if (arg === '--all') opts.all = true
    else if (arg === '--apply') opts.apply = true
    else if (arg.startsWith('--book=')) opts.book = arg.slice('--book='.length)
    else if (arg.startsWith('--limit=')) opts.limit = Math.max(1, Number(arg.slice('--limit='.length)) || Infinity)
    else if (arg.startsWith('--batch=')) opts.batchSize = Math.max(5, Math.min(50, Number(arg.slice('--batch='.length)) || 25))
    else if (arg.startsWith('--concurrency=')) opts.concurrency = Math.max(1, Math.min(8, Number(arg.slice('--concurrency='.length)) || 3))
  }
  return opts
}

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return {}
  const env = {}
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    env[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
  }
  return env
}

function loadJsonOrDefault(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return fallback
  }
}

function saveJsonAtomic(filePath, data) {
  const tmp = `${filePath}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, filePath)
}

function cleanIpaPiece(raw, accent) {
  if (typeof raw !== 'string') return ''
  let s = raw.replace(/^\/+|\/+$/g, '').replace(/\s+/g, '').trim()
  if (accent === 'uk') {
    s = s.replace(/\(r\)/gi, '')
  } else {
    s = s.replace(/\(r\)/gi, 'r')
  }
  return s
}

/** 校验单条模型输出是否合法 */
function validateEntry(inputWord, item) {
  if (!item || typeof item !== 'object') return null
  const expectedLower = inputWord.name.trim().toLowerCase()

  if (!Array.isArray(item.syllables) || item.syllables.length === 0) return null
  const syllables = item.syllables
    .map((s) => (typeof s === 'string' ? s.replace(/[-·•\s]/g, '').trim() : ''))
    .filter(Boolean)

  if (syllables.join('').toLowerCase() !== expectedLower) return null

  if (!Array.isArray(item.us) || item.us.length !== syllables.length) return null
  if (!Array.isArray(item.uk) || item.uk.length !== syllables.length) return null

  const us = item.us.map((p) => cleanIpaPiece(p, 'us'))
  const uk = item.uk.map((p) => cleanIpaPiece(p, 'uk'))
  if (us.some((p) => !p) || uk.some((p) => !p)) return null

  return {
    syllables,
    syllablePhonesUs: syllables.length >= 2 ? us : undefined,
    syllablePhonesUk: syllables.length >= 2 ? uk : undefined,
  }
}

async function callDeepSeekBatch({ apiKey, baseUrl, model, batch }) {
  const payloadWords = batch.map((w) => ({
    name: w.name,
    usphone: w.usphone || '',
    ukphone: w.ukphone || '',
  }))

  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `请处理以下 ${payloadWords.length} 个单词，严格按要求输出 JSON：\n${JSON.stringify(payloadWords)}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(90000),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`DeepSeek HTTP ${res.status}: ${errText || res.statusText}`)
  }

  const data = await res.json()
  const content = data?.choices?.[0]?.message?.content
  if (!content) {
    throw new Error('DeepSeek 返回空内容')
  }

  const parsed = JSON.parse(content)
  if (!Array.isArray(parsed?.items)) {
    throw new Error('DeepSeek 返回 JSON 缺少 items 数组')
  }
  return parsed.items
}

function applyMasterToDicts(dictFiles, master) {
  let totalUpdated = 0
  for (const filename of dictFiles) {
    const filePath = path.resolve(process.cwd(), 'public/dicts', filename)
    if (!fs.existsSync(filePath)) continue
    const list = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    let fileUpdated = 0

    for (const entry of list) {
      const key = (entry.name || '').trim().toLowerCase()
      const rec = master[key]
      if (!rec) continue
      if (rec.syllables.join('').toLowerCase() !== key) continue

      entry.syllables = rec.syllables
      if (rec.syllablePhonesUs && rec.syllablePhonesUk && rec.syllables.length >= 2) {
        entry.syllablePhonesUs = rec.syllablePhonesUs
        entry.syllablePhonesUk = rec.syllablePhonesUk
      } else {
        delete entry.syllablePhonesUs
        delete entry.syllablePhonesUk
      }
      fileUpdated++
    }

    saveJsonAtomic(filePath, list)
    console.log(`[apply] ${filename}: updated ${fileUpdated}/${list.length} entries`)
    totalUpdated += fileUpdated
  }
  console.log(`[apply] Done! Total updated entries: ${totalUpdated}`)
}

async function main() {
  const opts = parseArgs()
  const dictFiles = opts.all ? ALL_DICT_FILES : [opts.book]
  const master = loadJsonOrDefault(MASTER_PATH, {})

  if (opts.apply) {
    applyMasterToDicts(dictFiles, master)
    return
  }

  const env = loadEnvLocal()
  const apiKey = process.env.DEEPSEEK_API_KEY || env.DEEPSEEK_API_KEY
  const baseUrl = process.env.DEEPSEEK_BASE_URL || env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
  const model = process.env.DEEPSEEK_MODEL || env.DEEPSEEK_MODEL || 'deepseek-chat'

  if (!apiKey) {
    throw new Error('缺少 DEEPSEEK_API_KEY，请先在 .env.local 中填写')
  }

  // 收集去重待处理单词（跳过含空格短语及已完成的词）
  const pendingMap = new Map()
  for (const filename of dictFiles) {
    const filePath = path.resolve(process.cwd(), 'public/dicts', filename)
    if (!fs.existsSync(filePath)) {
      console.warn(`词库不存在，已跳过: ${filename}`)
      continue
    }
    const list = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    for (const entry of list) {
      const rawName = (entry.name || '').trim()
      if (!rawName || /[^a-zA-Z]/.test(rawName)) continue
      const key = rawName.toLowerCase()
      if (master[key]) continue
      if (!pendingMap.has(key)) {
        pendingMap.set(key, {
          key,
          name: rawName,
          usphone: entry.usphone || '',
          ukphone: entry.ukphone || '',
        })
      }
    }
  }

  const pendingList = Array.from(pendingMap.values()).slice(0, opts.limit)
  console.log(
    `Target books: ${dictFiles.join(', ')} | Already in master: ${Object.keys(master).length} | Pending this run: ${pendingList.length}`
  )
  if (pendingList.length === 0) {
    console.log('没有待处理的单词。如需回填到词库 JSON，请加 --apply 参数运行。')
    return
  }

  // 分批
  const batches = []
  for (let i = 0; i < pendingList.length; i += opts.batchSize) {
    batches.push(pendingList.slice(i, i + opts.batchSize))
  }

  const failedMap = loadJsonOrDefault(FAILED_PATH, {})
  let nextBatchIdx = 0
  let okCount = 0
  let failCount = 0

  async function worker(workerId) {
    while (true) {
      const idx = nextBatchIdx++
      if (idx >= batches.length) break
      const batch = batches[idx]

      let items = null
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          items = await callDeepSeekBatch({ apiKey, baseUrl, model, batch })
          break
        } catch (err) {
          console.warn(`[worker-${workerId}] batch ${idx + 1}/${batches.length} attempt ${attempt} failed:`, err.message)
          await new Promise((r) => setTimeout(r, 1500 * attempt))
        }
      }

      const returnedByName = new Map()
      if (Array.isArray(items)) {
        for (const item of items) {
          if (item?.name) {
            returnedByName.set(String(item.name).trim().toLowerCase(), item)
          }
        }
      }

      for (const word of batch) {
        const candidate = returnedByName.get(word.key)
        const valid = validateEntry(word, candidate)
        if (valid) {
          master[word.key] = valid
          delete failedMap[word.key]
          okCount++
        } else {
          failedMap[word.key] = {
            name: word.name,
            usphone: word.usphone,
            ukphone: word.ukphone,
            rawReturned: candidate || null,
          }
          failCount++
        }
      }

      // 每批完成后即时落盘（断点续传）
      saveJsonAtomic(MASTER_PATH, master)
      if (Object.keys(failedMap).length > 0) {
        saveJsonAtomic(FAILED_PATH, failedMap)
      }
      console.log(
        `[batch ${idx + 1}/${batches.length}] progress: ok=${okCount}, failed=${failCount}, totalMaster=${Object.keys(master).length}`
      )
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, (_, i) => worker(i + 1)))
  console.log(`\nFinished! ok=${okCount}, failed=${failCount}`)
  console.log(`Master saved to: scripts/master-syllables.json`)
  if (failCount > 0) {
    console.log(`Failed items logged to: scripts/master-syllables-failed.json (可重新运行脚本自动重试)`)
  }
  console.log(`抽检满意后，执行 --apply 回填词库 JSON，再运行 node scripts/generate-syllable-audio.mjs 生成音频池。`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})

