import crypto from 'node:crypto'
import { NextResponse } from 'next/server'

interface AliyunPayload {
  accessKeyId?: string
  accessKeySecret?: string
  bucket?: string
  region?: string
  pathPrefix?: string
  customDomain?: string
}

interface TencentPayload {
  secretId?: string
  secretKey?: string
  bucket?: string
  region?: string
  pathPrefix?: string
  customDomain?: string
}

function cleanSegment(raw: string): string {
  return raw.trim().replace(/^\/+|\/+$/g, '')
}

function safeExtension(filename: string): string {
  const match = filename.trim().match(/\.([a-zA-Z0-9]{1,8})$/)
  return match ? match[1].toLowerCase() : 'mp4'
}

function buildObjectKey(prefix: string, filename: string, customKey?: string): string {
  const cleanPrefix = cleanSegment(prefix || 'lingualoop/videos').replace(/[^a-zA-Z0-9/_-]/g, '')
  if (customKey) {
    const safeCustom = cleanSegment(customKey).replace(/[^a-zA-Z0-9._/-]/g, '')
    return cleanPrefix ? `${cleanPrefix}/${safeCustom}` : safeCustom
  }
  const now = new Date()
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const rand = crypto.randomBytes(4).toString('hex')
  const ext = safeExtension(filename)
  const leaf = `${ym}/${Date.now()}_${rand}.${ext}`
  return cleanPrefix ? `${cleanPrefix}/${leaf}` : leaf
}

function buildPublicUrl(host: string, objectKey: string, customDomain?: string): string {
  const domain = (customDomain || '').trim().replace(/\/+$/, '')
  if (domain) {
    const withProtocol = /^https?:\/\//i.test(domain) ? domain : `https://${domain}`
    return `${withProtocol}/${objectKey}`
  }
  return `https://${host}/${objectKey}`
}

/** 规范化阿里云 OSS Region：支持 cn-hangzhou / oss-cn-hangzhou / oss-cn-hangzhou.aliyuncs.com */
function normalizeAliyunHost(bucket: string, rawRegion: string): string {
  let r = rawRegion.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  if (r.includes('.aliyuncs.com')) {
    r = r.replace(/\.aliyuncs\.com$/i, '')
  }
  if (!r.startsWith('oss-')) {
    r = `oss-${r}`
  }
  return `${bucket}.${r}.aliyuncs.com`
}

/** 阿里云 OSS V1 预签名 PUT URL（10 分钟有效） */
function signAliyunOssPut(
  cfg: AliyunPayload,
  filename: string,
  contentType: string,
  customKey?: string
) {
  const accessKeyId = (cfg.accessKeyId || '').trim()
  const accessKeySecret = (cfg.accessKeySecret || '').trim()
  const bucket = (cfg.bucket || '').trim()
  const region = (cfg.region || '').trim()

  if (!accessKeyId || !accessKeySecret || !bucket || !region) {
    throw new Error('阿里云 OSS 配置不完整（请检查 AccessKey ID / Secret / Bucket / Region）')
  }

  const host = normalizeAliyunHost(bucket, region)
  const objectKey = buildObjectKey(cfg.pathPrefix || 'lingualoop/videos', filename, customKey)
  const expires = Math.floor(Date.now() / 1000) + 600

  const stringToSign = `PUT\n\n${contentType}\n${expires}\n/${bucket}/${objectKey}`
  const signature = crypto
    .createHmac('sha1', accessKeySecret)
    .update(stringToSign, 'utf8')
    .digest('base64')

  const uploadUrl =
    `https://${host}/${objectKey}` +
    `?OSSAccessKeyId=${encodeURIComponent(accessKeyId)}` +
    `&Expires=${expires}` +
    `&Signature=${encodeURIComponent(signature)}`

  return {
    uploadUrl,
    publicUrl: buildPublicUrl(host, objectKey, cfg.customDomain),
    objectKey,
    contentType,
  }
}

/** 规范化腾讯云 COS Region：支持 ap-guangzhou / cos.ap-guangzhou.myqcloud.com */
function normalizeTencentHost(bucket: string, rawRegion: string): string {
  let r = rawRegion.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  r = r.replace(/^cos\./i, '').replace(/\.myqcloud\.com$/i, '')
  return `${bucket}.cos.${r}.myqcloud.com`
}

function hmacSha1Hex(key: string, data: string): string {
  return crypto.createHmac('sha1', key).update(data, 'utf8').digest('hex')
}

function sha1Hex(data: string): string {
  return crypto.createHash('sha1').update(data, 'utf8').digest('hex')
}

/** 腾讯云 COS XML API 预签名 PUT URL（10 分钟有效） */
function signTencentCosPut(
  cfg: TencentPayload,
  filename: string,
  contentType: string,
  customKey?: string
) {
  const secretId = (cfg.secretId || '').trim()
  const secretKey = (cfg.secretKey || '').trim()
  const bucket = (cfg.bucket || '').trim()
  const region = (cfg.region || '').trim()

  if (!secretId || !secretKey || !bucket || !region) {
    throw new Error('腾讯云 COS 配置不完整（请检查 SecretId / SecretKey / Bucket / Region）')
  }

  const host = normalizeTencentHost(bucket, region)
  const objectKey = buildObjectKey(cfg.pathPrefix || 'lingualoop/videos', filename, customKey)
  const now = Math.floor(Date.now() / 1000)
  const expires = now + 600
  const keyTime = `${now};${expires}`

  const signKey = hmacSha1Hex(secretKey, keyTime)
  const httpString = `put\n/${objectKey}\n\nhost=${encodeURIComponent(host).toLowerCase()}\n`
  const stringToSign = `sha1\n${keyTime}\n${sha1Hex(httpString)}\n`
  const signature = hmacSha1Hex(signKey, stringToSign)

  const query = new URLSearchParams({
    'q-sign-algorithm': 'sha1',
    'q-ak': secretId,
    'q-sign-time': keyTime,
    'q-key-time': keyTime,
    'q-header-list': 'host',
    'q-url-param-list': '',
    'q-signature': signature,
  }).toString()

  return {
    uploadUrl: `https://${host}/${objectKey}?${query}`,
    publicUrl: buildPublicUrl(host, objectKey, cfg.customDomain),
    objectKey,
    contentType,
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      provider?: string
      config?: AliyunPayload | TencentPayload
      filename?: string
      contentType?: string
      customKey?: string
    }

    const provider = body.provider
    const filename = (body.filename || 'video.mp4').trim()
    const contentType = (body.contentType || 'video/mp4').trim()

    if (provider === 'aliyun') {
      const signed = signAliyunOssPut(
        (body.config || {}) as AliyunPayload,
        filename,
        contentType,
        body.customKey
      )
      return NextResponse.json(signed)
    }

    if (provider === 'tencent') {
      const signed = signTencentCosPut(
        (body.config || {}) as TencentPayload,
        filename,
        contentType,
        body.customKey
      )
      return NextResponse.json(signed)
    }

    return NextResponse.json(
      { error: { message: '不支持的对象存储服务商（仅支持 aliyun / tencent）' } },
      { status: 400 }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '生成上传签名失败'
    return NextResponse.json({ error: { message } }, { status: 400 })
  }
}

