/**
 * 对象存储（阿里云 OSS / 腾讯云 COS）配置与浏览器直传工具。
 *
 * 架构原则：
 * - 所有凭据加密保存在本机浏览器 localStorage，绝不上传云端数据库；
 * - 上传时向本站 `/api/storage/presign` 请求一次性预签名 PUT URL（服务端无状态签名，不落盘）；
 * - 视频文件由浏览器直接 PUT 上传至阿里云 OSS / 腾讯云 COS，不经 Next.js 服务器中转。
 */

export type ObjectStorageProvider = 'aliyun' | 'tencent'

export interface AliyunOssConfig {
  accessKeyId: string
  accessKeySecret: string
  bucket: string
  /** 地域节点，如 oss-cn-hangzhou 或 cn-hangzhou */
  region: string
  /** 对象存储路径前缀，默认 lingualoop/videos */
  pathPrefix: string
  /** 可选自定义加速域名，如 https://cdn.example.com */
  customDomain: string
}

export interface TencentCosConfig {
  secretId: string
  secretKey: string
  /** 存储桶名称，含 APPID，如 mybucket-1250000000 */
  bucket: string
  /** 地域简称，如 ap-guangzhou / ap-shanghai */
  region: string
  /** 对象存储路径前缀，默认 lingualoop/videos */
  pathPrefix: string
  /** 可选自定义加速域名，如 https://cdn.example.com */
  customDomain: string
}

export interface ObjectStorageConfig {
  provider: ObjectStorageProvider
  aliyun: AliyunOssConfig
  tencent: TencentCosConfig
}

export const DEFAULT_OBJECT_STORAGE_CONFIG: ObjectStorageConfig = {
  provider: 'aliyun',
  aliyun: {
    accessKeyId: '',
    accessKeySecret: '',
    bucket: '',
    region: 'oss-cn-hangzhou',
    pathPrefix: 'lingualoop/videos',
    customDomain: '',
  },
  tencent: {
    secretId: '',
    secretKey: '',
    bucket: '',
    region: 'ap-guangzhou',
    pathPrefix: 'lingualoop/videos',
    customDomain: '',
  },
}

export const OBJECT_STORAGE_PROVIDER_META: Record<
  ObjectStorageProvider,
  { name: string; vendor: string; regionExample: string; bucketExample: string; consoleUrl: string }
> = {
  aliyun: {
    name: '阿里云 OSS',
    vendor: 'Aliyun',
    regionExample: 'oss-cn-hangzhou',
    bucketExample: 'my-english-videos',
    consoleUrl: 'https://oss.console.aliyun.com/bucket',
  },
  tencent: {
    name: '腾讯云 COS',
    vendor: 'Tencent Cloud',
    regionExample: 'ap-guangzhou',
    bucketExample: 'my-videos-1250000000',
    consoleUrl: 'https://console.cloud.tencent.com/cos/bucket',
  },
}

export function isObjectStorageReady(config: ObjectStorageConfig): {
  ready: boolean
  reason?: string
} {
  if (config.provider === 'aliyun') {
    const a = config.aliyun
    if (!a.accessKeyId.trim()) return { ready: false, reason: '缺少阿里云 AccessKey ID' }
    if (!a.accessKeySecret.trim()) return { ready: false, reason: '缺少阿里云 AccessKey Secret' }
    if (!a.bucket.trim()) return { ready: false, reason: '缺少 Bucket 名称' }
    if (!a.region.trim()) return { ready: false, reason: '缺少 Region 地域' }
    return { ready: true }
  }

  const t = config.tencent
  if (!t.secretId.trim()) return { ready: false, reason: '缺少腾讯云 SecretId' }
  if (!t.secretKey.trim()) return { ready: false, reason: '缺少腾讯云 SecretKey' }
  if (!t.bucket.trim()) return { ready: false, reason: '缺少 Bucket 名称（含 APPID）' }
  if (!t.region.trim()) return { ready: false, reason: '缺少 Region 地域' }
  return { ready: true }
}

interface PresignResponse {
  uploadUrl: string
  publicUrl: string
  objectKey: string
  contentType: string
}

async function requestPresignedPutUrl(
  config: ObjectStorageConfig,
  params: { filename: string; contentType: string; customKey?: string; signal?: AbortSignal }
): Promise<PresignResponse> {
  const res = await fetch('/api/storage/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: config.provider,
      config: config.provider === 'aliyun' ? config.aliyun : config.tencent,
      filename: params.filename,
      contentType: params.contentType,
      ...(params.customKey ? { customKey: params.customKey } : {}),
    }),
    signal: params.signal,
  })

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
    throw new Error(errBody?.error?.message || `签名请求失败 (HTTP ${res.status})`)
  }

  return (await res.json()) as PresignResponse
}

/** 使用 XHR 直传至对象存储，支持实时进度与取消 */
function putBlobDirect(
  uploadUrl: string,
  blob: Blob,
  contentType: string,
  options?: { onProgress?: (percent: number) => void; signal?: AbortSignal }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl, true)
    xhr.setRequestHeader('Content-Type', contentType)

    const onAbort = () => {
      xhr.abort()
      reject(new Error('已取消上传'))
    }

    if (options?.signal) {
      if (options.signal.aborted) {
        onAbort()
        return
      }
      options.signal.addEventListener('abort', onAbort, { once: true })
    }

    const cleanup = () => {
      options?.signal?.removeEventListener('abort', onAbort)
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        const pct = Math.min(99, Math.round((e.loaded / e.total) * 100))
        options?.onProgress?.(pct)
      }
    }

    xhr.onload = () => {
      cleanup()
      if (xhr.status >= 200 && xhr.status < 300) {
        options?.onProgress?.(100)
        resolve()
      } else {
        const snippet = xhr.responseText?.slice(0, 180) || ''
        if (xhr.status === 403) {
          reject(new Error(`对象存储拒绝写入 (403)，请检查 AccessKey 权限、Bucket 与 Region 配置`))
        } else {
          reject(new Error(`上传失败 (HTTP ${xhr.status})${snippet ? `：${snippet}` : ''}`))
        }
      }
    }

    xhr.onerror = () => {
      cleanup()
      reject(
        new Error(
          '浏览器直传被拦截或网络失败：请检查存储桶的跨域规则（CORS）是否已放行当前域名及 PUT 方法'
        )
      )
    }

    xhr.ontimeout = () => {
      cleanup()
      reject(new Error('上传超时，请检查网络连接后重试'))
    }

    xhr.send(blob)
  })
}

/** 上传视频文件至已配置的对象存储，返回可长期播放的直链 URL */
export async function uploadVideoToObjectStorage(
  config: ObjectStorageConfig,
  file: File,
  options?: { onProgress?: (percent: number) => void; signal?: AbortSignal }
): Promise<{ url: string; objectKey: string }> {
  const ready = isObjectStorageReady(config)
  if (!ready.ready) {
    throw new Error(ready.reason || '对象存储尚未配置完成')
  }

  const contentType = file.type || 'video/mp4'
  const presigned = await requestPresignedPutUrl(config, {
    filename: file.name || 'video.mp4',
    contentType,
    signal: options?.signal,
  })

  await putBlobDirect(presigned.uploadUrl, file, presigned.contentType, options)
  return { url: presigned.publicUrl, objectKey: presigned.objectKey }
}

/** 测试对象存储凭据 + Bucket + 浏览器 CORS 跨域是否全部打通 */
export async function testObjectStorageConnection(
  config: ObjectStorageConfig
): Promise<{ success: boolean; latencyMs?: number; error?: string }> {
  const ready = isObjectStorageReady(config)
  if (!ready.ready) {
    return { success: false, error: ready.reason || '请先补全配置' }
  }

  const start = Date.now()
  try {
    const probeBlob = new Blob([`lingualoop-probe-${Date.now()}`], { type: 'text/plain' })
    const presigned = await requestPresignedPutUrl(config, {
      filename: '_lingualoop_probe.txt',
      contentType: 'text/plain',
      customKey: '_lingualoop_probe.txt',
    })
    await putBlobDirect(presigned.uploadUrl, probeBlob, presigned.contentType)
    return { success: true, latencyMs: Date.now() - start }
  } catch (err) {
    return {
      success: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : '连接测试失败',
    }
  }
}

/** 在浏览器本地读取视频文件的真实时长（整数秒），无需上传 */
export function readLocalVideoDuration(file: File): Promise<number | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true

    let settled = false
    const finish = (seconds: number | null) => {
      if (settled) return
      settled = true
      URL.revokeObjectURL(url)
      video.removeAttribute('src')
      video.load()
      resolve(seconds)
    }

    const timeout = window.setTimeout(() => finish(null), 5000)

    video.onloadedmetadata = () => {
      window.clearTimeout(timeout)
      const d = video.duration
      if (Number.isFinite(d) && d > 0) {
        finish(Math.max(1, Math.round(d)))
      } else {
        finish(null)
      }
    }

    video.onerror = () => {
      window.clearTimeout(timeout)
      finish(null)
    }

    video.src = url
  })
}

