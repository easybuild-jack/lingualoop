/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

/**
 * 离线批量预生成 IPA 音节音频池脚本（支持断点续传 + ffmpeg 首尾静音裁剪）
 *
 * 用法：
 *   node scripts/generate-syllable-audio.mjs
 *
 * 数据来源：
 *   1. 内置核心示例词（discover / orange / beautiful / education / computer 等）
 *   2. public/dicts/*.json 中已包含 syllablePhonesUs / syllablePhonesUk 的词条
 *
 * 输出路径：
 *   public/sounds/syllables/{us|uk}/{hash}.mp3
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import os from 'node:os'

const DICT_FILES = [
  'basewords.json',
  'essential4000.json',
  'CET_4_6.json',
  'kaoyan.json',
  'it-words.json',
]

const SEED_SYLLABLES = [
  { text: ['di', 'sco', 'ver'], us: ['dɪ', 'ˈskʌ', 'vər'], uk: ['dɪ', 'ˈskʌ', 'və'] },
  { text: ['o', 'range'], us: ['ˈɔː', 'rɪndʒ'], uk: ['ˈɒ', 'rɪndʒ'] },
  { text: ['beau', 'ti', 'ful'], us: ['ˈbjuː', 'tɪ', 'fəl'], uk: ['ˈbjuː', 'tɪ', 'fəl'] },
  { text: ['com', 'pu', 'ter'], us: ['kəm', 'ˈpjuː', 'tər'], uk: ['kəm', 'ˈpjuː', 'tə'] },
  { text: ['e', 'du', 'ca', 'tion'], us: ['ˌe', 'dʒu', 'ˈkeɪ', 'ʃən'], uk: ['ˌe', 'dʒu', 'ˈkeɪ', 'ʃən'] },
  { text: ['de', 've', 'lo', 'per'], us: ['dɪ', 'ˈve', 'lə', 'pər'], uk: ['dɪ', 'ˈve', 'lə', 'pə'] },
  { text: ['im', 'por', 'tant'], us: ['ɪm', 'ˈpɔːr', 'tənt'], uk: ['ɪm', 'ˈpɔː', 'tənt'] },
  { text: ['un', 'der', 'stand'], us: ['ˌʌn', 'dər', 'ˈstænd'], uk: ['ˌʌn', 'də', 'ˈstænd'] },
  { text: ['in', 'for', 'ma', 'tion'], us: ['ˌɪn', 'fər', 'ˈmeɪ', 'ʃən'], uk: ['ˌɪn', 'fə', 'ˈmeɪ', 'ʃən'] },
  { text: ['vo', 'ca', 'bu', 'la', 'ry'], us: ['voʊ', 'ˈkæ', 'bjə', 'le', 'ri'], uk: ['vəʊ', 'ˈkæ', 'bjʊ', 'lə', 'ri'] },
]

const VOICES = {
  uk: { lang: 'en-GB', voice: 'en-GB-SoniaNeural' },
  us: { lang: 'en-US', voice: 'en-US-JennyNeural' },
}

/** 与 src/lib/syllableAudio.ts 严格一致 */
function normalizeSyllableIpa(rawIpa, accent) {
  let s = rawIpa
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[ˈˌ'\s.·•-]/g, '')
    .replace(/g/g, 'ɡ')
    .replace(/:/g, 'ː')

  if (accent === 'uk') {
    s = s.replace(/\(r\)/gi, '')
  } else {
    s = s.replace(/\(r\)/gi, 'r')
  }
  return s.trim()
}

/** 与 src/lib/syllableAudio.ts 严格一致 */
function hashSyllableIpa(normalizedIpa) {
  let h1 = 0x811c9dc5
  let h2 = 0x84222325
  for (let i = 0; i < normalizedIpa.length; i++) {
    const code = normalizedIpa.charCodeAt(i)
    h1 ^= code & 0xff
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= (code >>> 8) ^ (code & 0xff)
    h2 = Math.imul(h2, 0x01000193)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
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

function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function trimSilenceWithFfmpeg(rawBuffer, outPath) {
  const tmpIn = path.join(os.tmpdir(), `syl_in_${Date.now()}_${Math.random().toString(36).slice(2)}.mp3`)
  fs.writeFileSync(tmpIn, rawBuffer)
  try {
    // 温和裁剪首尾纯静音，保留自然起音与尾音，避免截断爆破辅音
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i', tmpIn,
        '-af', 'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,areverse',
        '-b:a', '96k',
        outPath,
      ],
      { stdio: 'ignore' }
    )
    // 如果裁剪后文件异常过小（< 800 bytes），回退保存原始文件
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 800) {
      fs.writeFileSync(outPath, rawBuffer)
    }
  } catch {
    fs.writeFileSync(outPath, rawBuffer)
  } finally {
    fs.rmSync(tmpIn, { force: true })
  }
}

async function synthesize({ key, region, accent, ipa, text }) {
  const { lang, voice } = VOICES[accent]
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">
  <voice name="${voice}">
    <prosody rate="-10%">
      <phoneme alphabet="ipa" ph="${escapeXml(ipa)}">${escapeXml(text || 'a')}</phoneme>
    </prosody>
  </voice>
</speak>`

  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
      'User-Agent': 'LinguaLoop-Syllable-Batch',
    },
    body: ssml,
  })
  if (!res.ok) {
    throw new Error(`Azure HTTP ${res.status}: ${await res.text().catch(() => res.statusText)}`)
  }
  return Buffer.from(await res.arrayBuffer())
}

function collectTasks() {
  const map = new Map()
  const add = (accent, rawIpa, text) => {
    const ipa = normalizeSyllableIpa(rawIpa, accent)
    if (!ipa) return
    const hash = hashSyllableIpa(ipa)
    const key = `${accent}:${hash}`
    if (!map.has(key)) {
      map.set(key, { accent, ipa, hash, text: (text || 'a').replace(/[^a-zA-Z]/g, '') || 'a' })
    }
  }

  for (const seed of SEED_SYLLABLES) {
    seed.us.forEach((p, i) => add('us', p, seed.text[i]))
    seed.uk.forEach((p, i) => add('uk', p, seed.text[i]))
  }

  for (const filename of DICT_FILES) {
    const filePath = path.resolve(process.cwd(), 'public/dicts', filename)
    if (!fs.existsSync(filePath)) continue
    const list = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    for (const item of list) {
      const syls = Array.isArray(item.syllables) ? item.syllables : []
      if (syls.length < 2) continue
      if (Array.isArray(item.syllablePhonesUs) && item.syllablePhonesUs.length === syls.length) {
        item.syllablePhonesUs.forEach((p, i) => add('us', p, syls[i]))
      }
      if (Array.isArray(item.syllablePhonesUk) && item.syllablePhonesUk.length === syls.length) {
        item.syllablePhonesUk.forEach((p, i) => add('uk', p, syls[i]))
      }
    }
  }

  return Array.from(map.values())
}

async function main() {
  const env = loadEnvLocal()
  const key = process.env.AZURE_SPEECH_KEY || env.AZURE_SPEECH_KEY
  const region = process.env.AZURE_SPEECH_REGION || env.AZURE_SPEECH_REGION || 'southeastasia'
  if (!key) {
    throw new Error('缺少 AZURE_SPEECH_KEY，请先在 .env.local 中配置')
  }

  const useFfmpeg = hasFfmpeg()
  const tasks = collectTasks()
  const concurrency = 2
  console.log(`Collected ${tasks.length} unique syllable IPA tasks (ffmpeg trim: ${useFfmpeg}, concurrency: ${concurrency})`)

  let generated = 0
  let skipped = 0
  let failed = 0
  let nextIdx = 0

  async function worker() {
    while (true) {
      const idx = nextIdx++
      if (idx >= tasks.length) break
      const task = tasks[idx]

      const outDir = path.resolve(process.cwd(), 'public/sounds/syllables', task.accent)
      fs.mkdirSync(outDir, { recursive: true })
      const outPath = path.join(outDir, `${task.hash}.mp3`)

      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        skipped++
        continue
      }

      let ok = false
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const buf = await synthesize({
            key,
            region,
            accent: task.accent,
            ipa: task.ipa,
            text: task.text,
          })
          if (useFfmpeg) {
            trimSilenceWithFfmpeg(buf, outPath)
          } else {
            fs.writeFileSync(outPath, buf)
          }
          ok = true
          break
        } catch (err) {
          const isRateLimit = String(err.message).includes('429')
          if (attempt === 3) {
            console.error(`Failed [${task.accent}] /${task.ipa}/ (${task.text}):`, err.message)
          }
          await new Promise((r) => setTimeout(r, isRateLimit ? 3000 * attempt : 800 * attempt))
        }
      }

      if (ok) {
        generated++
        if (generated % 100 === 0) {
          console.log(`Progress: generated=${generated}, skipped=${skipped}, failed=${failed} / ${tasks.length}`)
        }
        await new Promise((r) => setTimeout(r, 120))
      } else {
        failed++
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  console.log(`Finished! generated=${generated}, skipped=${skipped}, failed=${failed}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})

