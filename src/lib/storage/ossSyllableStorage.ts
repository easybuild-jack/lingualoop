/**
 * 零依赖阿里云 OSS 音节音频读写工具（适配 Vercel Serverless 部署）
 *
 * 使用 Node 原生 crypto 实现阿里云 OSS V1 Authorization 签名，无需额外安装 ali-oss SDK。
 * 环境变量：
 * - ALIYUN_OSS_ACCESS_KEY_ID
 * - ALIYUN_OSS_ACCESS_KEY_SECRET
 * - ALIYUN_OSS_BUCKET
 * - ALIYUN_OSS_REGION (如 oss-cn-hangzhou 或 cn-hangzhou)
 * - ALIYUN_OSS_PREFIX (可选，默认 "lingualoop/syllables")
 */
import crypto from 'node:crypto'
import type { SyllableAccent } from '@/lib/syllableAudio'

interface OssConfig {
  accessKeyId: string
  accessKeySecret: string
  bucket: string
  host: string
  keyPrefix: string
}

function normalizeOssHost(bucket: string, rawRegion: string): string {
  let r = rawRegion.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  if (r.includes('.aliyuncs.com')) {
    r = r.replace(/\.aliyuncs\.com$/i, '')
  }
  if (!r.startsWith('oss-')) {
    r = `oss-${r}`
  }
  return `${bucket}.${r}.aliyuncs.com`
}

export function getOssConfig(): OssConfig | null {
  const accessKeyId = process.env.ALIYUN_OSS_ACCESS_KEY_ID?.trim()
  const accessKeySecret = process.env.ALIYUN_OSS_ACCESS_KEY_SECRET?.trim()
  const bucket = process.env.ALIYUN_OSS_BUCKET?.trim()
  const region = process.env.ALIYUN_OSS_REGION?.trim()
  if (!accessKeyId || !accessKeySecret || !bucket || !region) {
    return null
  }
  const keyPrefix = (process.env.ALIYUN_OSS_PREFIX || 'lingualoop/syllables').replace(/^\/+|\/+$/g, '')
  return {
    accessKeyId,
    accessKeySecret,
    bucket,
    host: normalizeOssHost(bucket, region),
    keyPrefix,
  }
}

export function buildSyllableOssKey(config: OssConfig, accent: SyllableAccent, hash: string): string {
  return config.keyPrefix ? `${config.keyPrefix}/${accent}/${hash}.mp3` : `${accent}/${hash}.mp3`
}

async function signedOssFetch(params: {
  config: OssConfig
  method: 'GET' | 'PUT' | 'HEAD'
  objectKey: string
  contentType?: string
  body?: Buffer
  extraHeaders?: Record<string, string>
  timeoutMs?: number
}): Promise<Response> {
  const { config, method, objectKey, contentType = '', body, extraHeaders = {}, timeoutMs = 15000 } = params
  const date = new Date().toUTCString()
  const canonicalResource = `/${config.bucket}/${objectKey}`
  const stringToSign = `${method}\n\n${contentType}\n${date}\n${canonicalResource}`
  const signature = crypto
    .createHmac('sha1', config.accessKeySecret)
    .update(stringToSign, 'utf8')
    .digest('base64')

  const headers: Record<string, string> = {
    Date: date,
    Authorization: `OSS ${config.accessKeyId}:${signature}`,
    ...extraHeaders,
  }
  if (contentType) {
    headers['Content-Type'] = contentType
  }

  return fetch(`https://${config.host}/${objectKey}`, {
    method,
    headers,
    body: body ? new Uint8Array(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  })
}

/** 从阿里云 OSS 读取已缓存的音节音频，未命中或未配置返回 null */
export async function getSyllableFromOss(accent: SyllableAccent, hash: string): Promise<Buffer | null> {
  const config = getOssConfig()
  if (!config) return null
  try {
    const res = await signedOssFetch({
      config,
      method: 'GET',
      objectKey: buildSyllableOssKey(config, accent, hash),
    })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.byteLength > 0 ? buf : null
  } catch {
    return null
  }
}

/** 将新合成的音节音频回写上传到阿里云 OSS（带永久强缓存头） */
export async function putSyllableToOss(
  accent: SyllableAccent,
  hash: string,
  audioBuffer: Buffer
): Promise<boolean> {
  const config = getOssConfig()
  if (!config) return false
  try {
    const res = await signedOssFetch({
      config,
      method: 'PUT',
      objectKey: buildSyllableOssKey(config, accent, hash),
      contentType: 'audio/mpeg',
      body: audioBuffer,
      extraHeaders: {
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
    return res.ok
  } catch {
    return false
  }
}

