/**
 * 音节 IPA 语音合成与持久化缓存接口（本地磁盘 + 阿里云 OSS 混合缓存）
 *
 * 混合方案的服务端兜底通道：
 * 1. 先查本地 public/sounds/syllables/{accent}/{hash}.mp3（开发环境）；
 * 2. 若未命中且配置了阿里云 OSS，则查 OSS（Vercel Serverless 核心缓存层，防止多节点重复合成）；
 * 3. 仍未命中时调用 Azure Speech Neural TTS（SSML <phoneme alphabet="ipa">）精准合成；
 * 4. 合成后自动回写阿里云 OSS（以及可写本地磁盘），后续任何请求直接命中静态 CDN，0 重复扣费。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import {
  hashSyllableIpa,
  normalizeSyllableIpa,
  type SyllableAccent,
} from '@/lib/syllableAudio'
import { getSyllableFromOss, putSyllableToOss } from '@/lib/storage/ossSyllableStorage'

export const runtime = 'nodejs'

const AZURE_VOICES: Record<SyllableAccent, { lang: string; voice: string }> = {
  uk: { lang: 'en-GB', voice: 'en-GB-SoniaNeural' },
  us: { lang: 'en-US', voice: 'en-US-JennyNeural' },
}

const MAX_IPA_LENGTH = 32
const MAX_TEXT_LENGTH = 24

/** 同进程并发去重，避免同一罕见音节同时触发多次 Azure 请求 */
const inFlightSyntheses = new Map<string, Promise<Buffer>>()

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

async function synthesizeWithAzure(params: {
  key: string
  region: string
  accent: SyllableAccent
  ipa: string
  text: string
}): Promise<Buffer> {
  const { lang, voice } = AZURE_VOICES[params.accent]
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">
  <voice name="${voice}">
    <prosody rate="-10%">
      <phoneme alphabet="ipa" ph="${escapeXml(params.ipa)}">${escapeXml(params.text)}</phoneme>
    </prosody>
  </voice>
</speak>`

  const endpoint = `https://${params.region}.tts.speech.microsoft.com/cognitiveservices/v1`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': params.key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
      'User-Agent': 'LinguaLoop-Syllable-TTS',
    },
    body: ssml,
    signal: AbortSignal.timeout(15000),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`Azure TTS HTTP ${res.status}: ${detail || res.statusText}`)
  }

  return Buffer.from(await res.arrayBuffer())
}

function audioResponse(bytes: Buffer, cacheHit: 'disk' | 'oss' | 'azure') {
  const body = new Uint8Array(bytes.byteLength)
  body.set(bytes)
  return new Response(body.buffer, {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Syllable-Cache': cacheHit,
    },
  })
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const rawIpa = searchParams.get('ipa') || ''
  const rawAccent: SyllableAccent = searchParams.get('accent') === 'uk' ? 'uk' : 'us'
  const rawText = (searchParams.get('text') || 'a').slice(0, MAX_TEXT_LENGTH)

  const ipa = normalizeSyllableIpa(rawIpa, rawAccent)
  if (!ipa || ipa.length > MAX_IPA_LENGTH) {
    return Response.json({ error: { message: '缺少或非法的音节 IPA 参数' } }, { status: 400 })
  }

  const hash = hashSyllableIpa(ipa)
  const cacheDir = path.join(process.cwd(), 'public', 'sounds', 'syllables', rawAccent)
  const cachePath = path.join(cacheDir, `${hash}.mp3`)

  // 1. L1 本地磁盘缓存命中
  try {
    const cached = await fs.readFile(cachePath)
    if (cached.byteLength > 0) {
      return audioResponse(cached, 'disk')
    }
  } catch {
    // 未命中本地缓存
  }

  // 2. L2 阿里云 OSS 缓存命中（Vercel Serverless 场景核心缓存层）
  const ossCached = await getSyllableFromOss(rawAccent, hash)
  if (ossCached) {
    return audioResponse(ossCached, 'oss')
  }

  // 3. 检查 Azure Speech 配置
  const key = process.env.AZURE_SPEECH_KEY?.trim()
  const region = process.env.AZURE_SPEECH_REGION?.trim() || 'southeastasia'
  if (!key) {
    return Response.json(
      { error: { message: '服务端未配置 AZURE_SPEECH_KEY，无法实时合成音节发音' } },
      { status: 503 }
    )
  }

  // 4. 并发去重合成并回写 R2 + 本地磁盘
  const flightKey = `${rawAccent}:${hash}`
  let task = inFlightSyntheses.get(flightKey)
  if (!task) {
    task = synthesizeWithAzure({
      key,
      region,
      accent: rawAccent,
      ipa,
      text: rawText.replace(/[^a-zA-Z]/g, '') || 'a',
    })
      .then(async (buf) => {
        await Promise.allSettled([
          putSyllableToOss(rawAccent, hash, buf),
          fs
            .mkdir(cacheDir, { recursive: true })
            .then(() => fs.writeFile(cachePath, buf)),
        ])
        return buf
      })
      .finally(() => {
        if (inFlightSyntheses.get(flightKey) === task) {
          inFlightSyntheses.delete(flightKey)
        }
      })
    inFlightSyntheses.set(flightKey, task)
  }

  try {
    const buf = await task
    return audioResponse(buf, 'azure')
  } catch (err) {
    const message = err instanceof Error ? err.message : '音节合成失败'
    return Response.json({ error: { message } }, { status: 502 })
  }
}
