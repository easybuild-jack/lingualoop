/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

/**
 * 一键并发上传本地音节音频池（public/sounds/syllables/）到阿里云 OSS
 *
 * 特性：
 * - 零外部依赖（纯 Node crypto 实现阿里云 OSS V1 签名）
 * - 默认 12 并发 + HEAD 检查断点续传（已存在文件自动跳过；加 --force 强制覆盖）
 * - 自动附带 Content-Type: audio/mpeg 与永久强缓存头 Cache-Control: public, max-age=31536000, immutable
 *
 * 用法：
 *   node scripts/upload-syllables-to-oss.mjs
 *   node scripts/upload-syllables-to-oss.mjs --concurrency=16
 *   node scripts/upload-syllables-to-oss.mjs --force
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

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

function parseArgs() {
  const args = process.argv.slice(2)
  const opts = { concurrency: 12, force: false }
  for (const arg of args) {
    if (arg === '--force') opts.force = true
    else if (arg.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(32, Number(arg.slice('--concurrency='.length)) || 12))
    }
  }
  return opts
}

function normalizeOssHost(bucket, rawRegion) {
  let r = rawRegion.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  if (r.includes('.aliyuncs.com')) {
    r = r.replace(/\.aliyuncs\.com$/i, '')
  }
  if (!r.startsWith('oss-')) {
    r = `oss-${r}`
  }
  return `${bucket}.${r}.aliyuncs.com`
}

async function signedOssFetch({ config, method, objectKey, contentType = '', body, extraHeaders = {} }) {
  const date = new Date().toUTCString()
  const canonicalResource = `/${config.bucket}/${objectKey}`
  const stringToSign = `${method}\n\n${contentType}\n${date}\n${canonicalResource}`
  const signature = crypto
    .createHmac('sha1', config.accessKeySecret)
    .update(stringToSign, 'utf8')
    .digest('base64')

  const headers = {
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
    signal: AbortSignal.timeout(20000),
  })
}

function collectLocalAudioFiles(baseDir) {
  const results = []
  for (const accent of ['us', 'uk']) {
    const dir = path.join(baseDir, accent)
    if (!fs.existsSync(dir)) continue
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.mp3')) continue
      results.push({
        accent,
        filename: file,
        localPath: path.join(dir, file),
      })
    }
  }
  return results
}

async function main() {
  const opts = parseArgs()
  const env = loadEnvLocal()

  const accessKeyId = (process.env.ALIYUN_OSS_ACCESS_KEY_ID || env.ALIYUN_OSS_ACCESS_KEY_ID || '').trim()
  const accessKeySecret = (process.env.ALIYUN_OSS_ACCESS_KEY_SECRET || env.ALIYUN_OSS_ACCESS_KEY_SECRET || '').trim()
  const bucket = (process.env.ALIYUN_OSS_BUCKET || env.ALIYUN_OSS_BUCKET || '').trim()
  const region = (process.env.ALIYUN_OSS_REGION || env.ALIYUN_OSS_REGION || '').trim()
  const keyPrefix = (process.env.ALIYUN_OSS_PREFIX || env.ALIYUN_OSS_PREFIX || 'lingualoop/syllables').replace(/^\/+|\/+$/g, '')

  if (!accessKeyId || !accessKeySecret || !bucket || !region) {
    throw new Error('缺少阿里云 OSS 配置，请先在 .env.local 中填写 ALIYUN_OSS_ACCESS_KEY_ID / ALIYUN_OSS_ACCESS_KEY_SECRET / ALIYUN_OSS_BUCKET / ALIYUN_OSS_REGION')
  }

  const config = {
    accessKeyId,
    accessKeySecret,
    bucket,
    host: normalizeOssHost(bucket, region),
    keyPrefix,
  }

  const baseDir = path.resolve(process.cwd(), 'public/sounds/syllables')
  const files = collectLocalAudioFiles(baseDir)
  if (files.length === 0) {
    console.log('未在 public/sounds/syllables/ 找到 mp3 文件。')
    return
  }

  console.log(`Uploading ${files.length} mp3 files to Aliyun OSS "${config.host}/${config.keyPrefix}" (concurrency: ${opts.concurrency}, force: ${opts.force})`)

  let uploaded = 0
  let skipped = 0
  let failed = 0
  let nextIdx = 0

  async function worker() {
    while (true) {
      const idx = nextIdx++
      if (idx >= files.length) break
      const item = files[idx]
      const objectKey = config.keyPrefix
        ? `${config.keyPrefix}/${item.accent}/${item.filename}`
        : `${item.accent}/${item.filename}`

      let ok = false
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          if (!opts.force) {
            const headRes = await signedOssFetch({ config, method: 'HEAD', objectKey })
            if (headRes.ok) {
              skipped++
              ok = true
              break
            }
          }

          const body = fs.readFileSync(item.localPath)
          const putRes = await signedOssFetch({
            config,
            method: 'PUT',
            objectKey,
            contentType: 'audio/mpeg',
            body,
            extraHeaders: {
              'Cache-Control': 'public, max-age=31536000, immutable',
            },
          })

          if (!putRes.ok) {
            const errText = await putRes.text().catch(() => putRes.statusText)
            throw new Error(`HTTP ${putRes.status}: ${errText}`)
          }

          uploaded++
          ok = true
          break
        } catch (err) {
          if (attempt === 3) {
            console.error(`Failed ${objectKey}:`, err.message)
          }
          await new Promise((r) => setTimeout(r, 800 * attempt))
        }
      }

      if (!ok) failed++
      const done = uploaded + skipped + failed
      if (done % 200 === 0 || done === files.length) {
        console.log(`Progress: uploaded=${uploaded}, skipped=${skipped}, failed=${failed} / ${files.length}`)
      }
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, () => worker()))
  console.log(`\nFinished! uploaded=${uploaded}, skipped=${skipped}, failed=${failed}`)
  console.log(`前端环境变量 NEXT_PUBLIC_SYLLABLE_AUDIO_BASE_URL 可配为：https://${config.host}/${config.keyPrefix} (或你的自定义加速域名/${config.keyPrefix})`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})

