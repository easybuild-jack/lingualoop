'use client'

import React, { useState, useRef, useEffect, useMemo } from 'react'
import { X, Upload, Check, AlertCircle, Loader2, Sparkles } from 'lucide-react'
import {
  type ReadingArticle,
  SAMPLE_UPLOAD_TEMPLATE,
} from '@/resources/readingData'
import {
  parseReadingImportContent,
  enrichReadingArticleWithAi,
} from '@/lib/readingImport'
import { dictionaryLoader } from '@/core/dictionaryLoader'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import { CloudVisibilityField } from '@/components/cloud/VisibilityPicker'
import { contentOwnerFor, type ContentVisibility } from '@/core/cloud/visibility'

interface ReadingUploadModalProps {
  isOpen: boolean
  onClose: () => void
  onAddArticle: (article: ReadingArticle) => void
}

export function ReadingUploadModal({
  isOpen,
  onClose,
  onAddArticle,
}: ReadingUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [rawContent, setRawContent] = useState('')
  const [error, setError] = useState('')
  const [visibility, setVisibility] = useState<ContentVisibility>('personal')
  const [lexiconVersion, setLexiconVersion] = useState(0)
  const [isSaving, setIsSaving] = useState(false)
  const [enrichProgress, setEnrichProgress] = useState<{ done: number; total: number } | null>(null)

  const aiConfig = useAiAssistantStore((s) => s.aiConfig)
  const isAiConfigured = aiConfig.enabled !== false && Boolean(aiConfig.apiKey?.trim())

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    // 预热离线词典索引，完成后刷新解析结果以提升本地音标命中率
    dictionaryLoader.ensureLexiconIndex().then(() => {
      if (!cancelled) {
        setLexiconVersion((v) => v + 1)
      }
    })
    return () => {
      cancelled = true
    }
  }, [isOpen])

  const resetForm = () => {
    setTitle('')
    setRawContent('')
    setError('')
    setEnrichProgress(null)
  }

  const handleClose = () => {
    if (isSaving) return
    resetForm()
    onClose()
  }

  const parsedResult = useMemo(() => {
    void lexiconVersion
    return parseReadingImportContent(rawContent)
  }, [rawContent, lexiconVersion])

  const parsedSentenceCount = parsedResult.totalSentences

  const missingSummary = useMemo(() => {
    const parts: string[] = []
    if (parsedResult.missingZhCount > 0) parts.push('中文译文')
    if (parsedResult.missingIpaCount > 0) parts.push('生词音标')
    return parts.join('与')
  }, [parsedResult.missingZhCount, parsedResult.missingIpaCount])

  if (!isOpen) return null

  const handleFillSample = () => {
    if (isSaving) return
    setTitle('Reflections on Growth & Patience · 关于成长与耐心的思考')
    setRawContent(SAMPLE_UPLOAD_TEMPLATE)
    setError('')
  }

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_UPLOAD_TEMPLATE], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'reading-article-template.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const content = (ev.target?.result as string) || ''
      setRawContent(content)
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, ''))
      }
      setError('')
    }
    reader.readAsText(file)
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (isSaving) return

    if (!title.trim()) {
      setError('请输入文章标题')
      return
    }

    if (parsedSentenceCount === 0) {
      setError('请输入至少一句有效文章内容')
      return
    }

    setIsSaving(true)
    setError('')
    try {
      // 提交前确保离线词典就绪，避免刚打开弹窗就提交时漏掉本地音标
      await dictionaryLoader.ensureLexiconIndex()
      const latestParsed = parseReadingImportContent(rawContent)
      if (latestParsed.totalSentences === 0) {
        setError('请输入至少一句有效文章内容')
        return
      }

      let finalParagraphs = latestParsed.paragraphs
      if (latestParsed.incompleteCount > 0) {
        const enriched = await enrichReadingArticleWithAi(latestParsed, (progress) =>
          setEnrichProgress(progress)
        )
        finalParagraphs = enriched.paragraphs
        setEnrichProgress(null)
      }

      const owner = contentOwnerFor(visibility)
      const newArticle: ReadingArticle = {
        id: `reading_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ...(owner !== undefined ? { accountId: owner } : {}),
        title: title.trim(),
        paragraphs: finalParagraphs,
        isCustom: true,
        createdAt: Date.now(),
      }

      onAddArticle(newArticle)
      resetForm()
      onClose()
    } finally {
      setEnrichProgress(null)
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-fadeIn select-none">
      <div className="w-full max-w-3xl h-[680px] max-h-[92vh] rounded-xl border border-border bg-sidebar p-6 flex flex-col gap-4 shadow-xl text-foreground overflow-hidden">
        {/* 顶部标题栏 */}
        <div className="shrink-0 flex items-center justify-between border-b border-border pb-3.5">
          <div>
            <h3 className="text-base font-semibold text-foreground">上传自定义文章</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              支持直接粘贴纯英文段落、规定格式文本，或上传 .txt / .csv 文件
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className="size-8 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* 文章标题 */}
        <div className="shrink-0">
          <label className="block text-xs text-muted-foreground mb-1.5">
            文章标题 <span className="text-primary">*</span>
          </label>
          <input
            type="text"
            value={title}
            disabled={isSaving}
            onChange={(e) => {
              setTitle(e.target.value)
              if (error) setError('')
            }}
            placeholder="例如：The Art of Slow Reading · 慢读的艺术"
            className="w-full h-9 px-3 rounded-md border border-border bg-muted text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary transition-colors disabled:opacity-60"
          />
          <CloudVisibilityField value={visibility} onChange={setVisibility} label="资料归属" className="mt-3" />
        </div>

        {/* 格式说明卡片 */}
        <div className="shrink-0 rounded-md border border-border bg-card p-3 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-foreground">
              支持格式：直接粘贴纯英文（空行分段，自动分句），或用竖线 <code className="text-primary font-mono">|</code> 分隔「英文 | 音标 | 译文」/「英文 | 译文」
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleFillSample}
                disabled={isSaving}
                className="text-primary hover:underline cursor-pointer disabled:opacity-50"
              >
                填入示例文章
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="text-accent hover:underline cursor-pointer"
              >
                下载标准模板 (.txt)
              </button>
            </div>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            示例：Reading shapes the mind. | ˈriːdɪŋ ʃeɪps ðə maɪnd | 阅读塑造心智。
          </p>
          <p className="text-xs text-muted-foreground">
            提示：缺失中文译文或本地词典未收录的生词音标时，已配置 AI 将自动补全；未配置 AI 将使用本地 5 万词库默认兜底入库。
          </p>
        </div>

        {/* 文本粘贴 / 文件上传 */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5">
          <div className="shrink-0 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              文章内容（已识别{' '}
              <span className="font-mono text-primary">{parsedResult.paragraphs.length}</span> 段 /{' '}
              <span className="font-mono text-primary">{parsedSentenceCount}</span> 句）
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSaving}
              className="text-foreground hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Upload className="size-3.5" />
              <span>从本地文件读取 (.txt / .csv) →</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <textarea
            value={rawContent}
            disabled={isSaving}
            onChange={(e) => {
              setRawContent(e.target.value)
              if (error) setError('')
            }}
            placeholder={`可直接粘贴纯英文段落（空行分段），或按竖线格式粘贴：\nReading shapes the mind. | ˈriːdɪŋ ʃeɪps ðə maɪnd | 阅读塑造心智。\nEvery book opens a window to a new world. | 每本书都打开一扇通往新世界的窗。`}
            className="flex-1 min-h-0 w-full p-3.5 rounded-md border border-border bg-muted font-mono text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/50 outline-none resize-none focus:border-primary transition-colors custom-scrollbar disabled:opacity-60"
          />

          {/* 补全状态提示 */}
          {parsedSentenceCount > 0 && (
            <div className="shrink-0 text-xs flex items-center gap-1.5">
              {parsedResult.incompleteCount === 0 ? (
                <span className="text-emerald-500 inline-flex items-center gap-1">
                  <Check className="size-3.5 shrink-0" />
                  数据结构完整，保存时将直接入库（无需 AI 补全）
                </span>
              ) : isAiConfigured ? (
                <span className="text-primary inline-flex items-center gap-1">
                  <Sparkles className="size-3.5 shrink-0" />
                  其中 {parsedResult.incompleteCount} 句缺少{missingSummary || '完整标注'}，保存时将自动调用 AI 补全
                </span>
              ) : (
                <span className="text-amber-500 inline-flex items-center gap-1">
                  <AlertCircle className="size-3.5 shrink-0" />
                  其中 {parsedResult.incompleteCount} 句缺少{missingSummary || '完整标注'}（未配置 AI，将按本地词典默认方式兜底入库）
                </span>
              )}
            </div>
          )}
        </div>

        {/* 底部按钮 */}
        <div className="shrink-0 flex items-center justify-between pt-3 border-t border-border">
          <div className="text-xs text-destructive flex items-center gap-1.5">
            {error && (
              <>
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{error}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSaving}
              className="h-9 px-4 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSaving}
              className="h-9 px-4 rounded-md text-xs font-medium bg-primary hover:bg-primary/90 text-primary-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>
                    {enrichProgress
                      ? `AI 补全中 (${enrichProgress.done}/${enrichProgress.total})…`
                      : '保存中…'}
                  </span>
                </>
              ) : (
                <>
                  <Check className="size-3.5" />
                  <span>保存并开始阅读</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
