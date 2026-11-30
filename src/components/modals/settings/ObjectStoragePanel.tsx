'use client'

import React, { useState } from 'react'
import {
  CloudUpload,
  Eye,
  EyeOff,
  Activity,
  Loader2,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  RotateCcw,
} from 'lucide-react'
import { useObjectStorageStore } from '@/store/useObjectStorageStore'
import {
  OBJECT_STORAGE_PROVIDER_META,
  isObjectStorageReady,
  testObjectStorageConnection,
  type ObjectStorageProvider,
} from '@/lib/storage/objectStorageConfig'

const PROVIDERS: ObjectStorageProvider[] = ['aliyun', 'tencent']

export function ObjectStoragePanel() {
  const { config, setProvider, updateAliyun, updateTencent, resetConfig } = useObjectStorageStore()
  const [showSecret, setShowSecret] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    success: boolean
    latencyMs?: number
    error?: string
  } | null>(null)

  const provider = config.provider
  const meta = OBJECT_STORAGE_PROVIDER_META[provider]
  const ready = isObjectStorageReady(config)

  const handleTest = async () => {
    if (isTesting) return
    setIsTesting(true)
    setTestResult(null)
    try {
      const res = await testObjectStorageConnection(config)
      setTestResult(res)
    } finally {
      setIsTesting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <CloudUpload className="size-4 text-primary" />
            <span>对象存储（视频直传）</span>
          </h3>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
            配置自己的阿里云 OSS 或腾讯云 COS，即可在「听力广场」直接上传本地视频文件并自动生成直链。凭据仅加密保存在本机浏览器，服务端无状态签名不落盘。
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetConfig()
            setTestResult(null)
          }}
          className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-border text-xs text-muted-foreground hover:text-white hover:bg-muted transition-colors cursor-pointer"
          title="恢复默认配置"
        >
          <RotateCcw className="size-3.5" />
          <span>重置</span>
        </button>
      </div>

      {/* 服务商切换 */}
      <div>
        <label className="block text-xs font-medium text-muted-foreground mb-2">存储服务商</label>
        <div className="grid grid-cols-2 gap-3">
          {PROVIDERS.map((id) => {
            const p = OBJECT_STORAGE_PROVIDER_META[id]
            const active = provider === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setProvider(id)
                  setTestResult(null)
                }}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-primary bg-primary/10 text-white'
                    : 'border-border bg-card/40 text-muted-foreground hover:text-white hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{p.name}</span>
                  <span className="text-[11px] font-mono opacity-70">{p.vendor}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {id === 'aliyun' ? '支持 OSS V1 预签名浏览器直传' : '支持 COS 预签名浏览器直传'}
                </p>
              </button>
            )
          })}
        </div>
      </div>

      {/* 表单字段 */}
      <div className="p-5 rounded-xl border border-border bg-card/30 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-white">{meta.name} 凭据与存储桶</span>
          <a
            href={meta.consoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <span>打开控制台</span>
            <ExternalLink className="size-3" />
          </a>
        </div>

        {provider === 'aliyun' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                AccessKey ID <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={config.aliyun.accessKeyId}
                onChange={(e) => {
                  updateAliyun({ accessKeyId: e.target.value })
                  setTestResult(null)
                }}
                placeholder="LTAI5t..."
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                AccessKey Secret <span className="text-primary">*</span>
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={config.aliyun.accessKeySecret}
                  onChange={(e) => {
                    updateAliyun({ accessKeySecret: e.target.value })
                    setTestResult(null)
                  }}
                  placeholder="请输入 AccessKey Secret"
                  className="w-full h-9 pl-3 pr-9 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label={showSecret ? '隐藏密钥' : '显示密钥'}
                >
                  {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                Bucket 名称 <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={config.aliyun.bucket}
                onChange={(e) => {
                  updateAliyun({ bucket: e.target.value })
                  setTestResult(null)
                }}
                placeholder={meta.bucketExample}
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                Region 地域 <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={config.aliyun.region}
                onChange={(e) => {
                  updateAliyun({ region: e.target.value })
                  setTestResult(null)
                }}
                placeholder={meta.regionExample}
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">目录前缀（可选）</label>
              <input
                type="text"
                value={config.aliyun.pathPrefix}
                onChange={(e) => updateAliyun({ pathPrefix: e.target.value })}
                placeholder="lingualoop/videos"
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">自定义访问域名（可选）</label>
              <input
                type="url"
                value={config.aliyun.customDomain}
                onChange={(e) => updateAliyun({ customDomain: e.target.value })}
                placeholder="https://cdn.example.com"
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                SecretId <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={config.tencent.secretId}
                onChange={(e) => {
                  updateTencent({ secretId: e.target.value })
                  setTestResult(null)
                }}
                placeholder="AKID..."
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                SecretKey <span className="text-primary">*</span>
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={config.tencent.secretKey}
                  onChange={(e) => {
                    updateTencent({ secretKey: e.target.value })
                    setTestResult(null)
                  }}
                  placeholder="请输入 SecretKey"
                  className="w-full h-9 pl-3 pr-9 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label={showSecret ? '隐藏密钥' : '显示密钥'}
                >
                  {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                Bucket 名称（含 APPID） <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={config.tencent.bucket}
                onChange={(e) => {
                  updateTencent({ bucket: e.target.value })
                  setTestResult(null)
                }}
                placeholder={meta.bucketExample}
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                Region 地域 <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={config.tencent.region}
                onChange={(e) => {
                  updateTencent({ region: e.target.value })
                  setTestResult(null)
                }}
                placeholder={meta.regionExample}
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">目录前缀（可选）</label>
              <input
                type="text"
                value={config.tencent.pathPrefix}
                onChange={(e) => updateTencent({ pathPrefix: e.target.value })}
                placeholder="lingualoop/videos"
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">自定义访问域名（可选）</label>
              <input
                type="url"
                value={config.tencent.customDomain}
                onChange={(e) => updateTencent({ customDomain: e.target.value })}
                placeholder="https://cdn.example.com"
                className="w-full h-9 px-3 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        )}

        {/* 测试连通性与 CORS */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border/60">
          <div className="text-xs">
            {testResult ? (
              testResult.success ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-500">
                  <CheckCircle className="size-3.5" />
                  <span>上传权限与跨域（CORS）测试通过（{testResult.latencyMs}ms）</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-destructive">
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span>{testResult.error}</span>
                </span>
              )
            ) : (
              <span className="text-muted-foreground">
                {ready.ready ? '配置已自动保存到本机，可点击右侧测试上传与跨域。' : ready.reason}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!ready.ready || isTesting}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-muted/60 hover:bg-muted text-xs font-medium text-foreground transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isTesting ? (
              <Loader2 className="size-3.5 animate-spin text-primary" />
            ) : (
              <Activity className="size-3.5 text-primary" />
            )}
            <span>{isTesting ? '测试中…' : '测试上传与跨域'}</span>
          </button>
        </div>
      </div>

      {/* 控制台配置指引 */}
      <div className="p-4 rounded-xl border border-dashed border-border text-xs text-muted-foreground space-y-1.5 leading-relaxed">
        <p className="font-semibold text-foreground">首次使用请在云控制台完成两项一次性设置：</p>
        <p>
          1. <strong>跨域规则（CORS）</strong>：允许来源填你的站点域名（或 <code>*</code>），允许方法勾选{' '}
          <code>GET</code>、<code>PUT</code>、<code>HEAD</code>，允许 Header 填 <code>*</code>。
        </p>
        <p>
          2. <strong>读权限</strong>：建议将 Bucket 设为「公共读」（可搭配 Referer 防盗链），确保上传生成的视频直链可长期播放。
        </p>
      </div>
    </div>
  )
}

