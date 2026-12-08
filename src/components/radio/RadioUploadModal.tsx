'use client'

import React, { useState, useId, useRef, useEffect, useMemo } from 'react'
import {
  type RadioItem,
  type RadioCategory,
  type RadioScenario,
  RADIO_CATEGORY_LABELS,
} from '@/resources/radioData'
import {
  X,
  Link2,
  Check,
  AlertCircle,
  Upload,
  FileJson,
  FileText,
  Loader2,
  Sparkles,
  CloudUpload,
  Film,
  Settings,
} from 'lucide-react'
import { CloudVisibilityField } from '@/components/cloud/VisibilityPicker'
import { contentOwnerFor, type ContentVisibility } from '@/core/cloud/visibility'
import { isCloudSignedIn } from '@/core/cloud/config'
import type { TranslationBook } from '@/types'
import { DEFAULT_TRANSLATION_BOOKS } from '@/resources/translateData'
import type { ReadingArticle } from '@/resources/readingData'
import { useTranslateStore } from '@/store/useTranslateStore'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { useObjectStorageStore } from '@/store/useObjectStorageStore'
import { dictionaryLoader } from '@/core/dictionaryLoader'
import {
  OBJECT_STORAGE_PROVIDER_META,
  isObjectStorageReady,
  readLocalVideoDuration,
  uploadVideoToObjectStorage,
} from '@/lib/storage/objectStorageConfig'
import {
  parseSentenceImportContent,
  enrichIncompleteSentencesWithAi,
  type ParsedSentenceImportResult,
} from '@/lib/sentenceImport'
import {
  parseReadingImportContent,
  enrichReadingArticleWithAi,
  type ParsedReadingImportResult,
} from '@/lib/readingImport'
import {
  saveCustomReadingArticle,
  deleteCustomReadingArticle,
} from '@/lib/readingStorage'

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function normalizeMediaUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** 「分 / 秒」两个输入框换算成整数秒，填写不完整或为 0 时返回 null */
function parseDurationSeconds(minutes: string, seconds: string): number | null {
  const m = minutes.trim() ? Number(minutes) : 0
  const s = seconds.trim() ? Number(seconds) : 0
  if (!Number.isInteger(m) || !Number.isInteger(s) || m < 0 || s < 0 || s >= 60) return null
  const total = m * 60 + s
  return total > 0 ? total : null
}

interface RadioUploadModalProps {
  isOpen: boolean
  defaultCategory: RadioCategory
  onClose: () => void
  /** 返回 false 表示保存失败（错误已提示），弹窗保持打开 */
  onAddItem: (item: RadioItem) => boolean | Promise<boolean>
}

const CATEGORIES: RadioCategory[] = ['phrases', 'dialogue', 'radio']

const COMMON_SCENARIOS = [
  '日常生活',
  '职场商务',
  '旅游出行',
  '餐饮美食',
  '购物消费',
]

export function RadioUploadModal({
  isOpen,
  defaultCategory,
  onClose,
  onAddItem,
}: RadioUploadModalProps) {
  // 关闭时整棵子树卸载，下次打开时各表单项自然回到初始值，无需手动重置
  if (!isOpen) return null
  return (
    <RadioUploadDialog
      defaultCategory={defaultCategory}
      onClose={onClose}
      onAddItem={onAddItem}
    />
  )
}

interface RadioUploadDialogProps {
  defaultCategory: RadioCategory
  onClose: () => void
  onAddItem: (item: RadioItem) => boolean | Promise<boolean>
}

function RadioUploadDialog({ defaultCategory, onClose, onAddItem }: RadioUploadDialogProps) {
  const [category, setCategory] = useState<RadioCategory>(defaultCategory)
  const [title, setTitle] = useState('')
  const [scenario, setScenario] = useState<RadioScenario>('')
  const [customScenario, setCustomScenario] = useState('')
  const [error, setError] = useState('')
  const [sourceMode, setSourceMode] = useState<'link' | 'upload'>('link')
  const [linkUrl, setLinkUrl] = useState('')
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [uploadedUrl, setUploadedUrl] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)
  const videoFileInputId = useId()
  const [visibility, setVisibility] = useState<ContentVisibility>('personal')
  const [durationMin, setDurationMin] = useState('')
  const [durationSec, setDurationSec] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [deckFileName, setDeckFileName] = useState('')
  const [parsedDeck, setParsedDeck] = useState<ParsedSentenceImportResult | null>(null)
  const [deckError, setDeckError] = useState('')
  const [enrichProgress, setEnrichProgress] = useState<{ done: number; total: number } | null>(null)
  const deckFileInputId = useId()
  const [articleFileName, setArticleFileName] = useState('')
  const [articleRawContent, setArticleRawContent] = useState('')
  const [articleError, setArticleError] = useState('')
  const [lexiconVersion, setLexiconVersion] = useState(0)
  const [articleEnrichProgress, setArticleEnrichProgress] = useState<{ done: number; total: number } | null>(null)
  const articleFileInputId = useId()

  const aiConfig = useAiAssistantStore((s) => s.aiConfig)
  const isAiConfigured = aiConfig.enabled !== false && Boolean(aiConfig.apiKey?.trim())
  const storageConfig = useObjectStorageStore((s) => s.config)
  const storageStatus = isObjectStorageReady(storageConfig)
  const storageMeta = OBJECT_STORAGE_PROVIDER_META[storageConfig.provider]
  const setSettingsModalOpen = useWorkspaceStore((s) => s.setSettingsModalOpen)

  // 组件挂载时预热离线词典（完成后刷新解析结果以提升本地音标命中率）；卸载时中止未完成的上传
  useEffect(() => {
    let cancelled = false
    dictionaryLoader.ensureLexiconIndex().then(() => {
      if (!cancelled) {
        setLexiconVersion((v) => v + 1)
      }
    })
    return () => {
      cancelled = true
      uploadAbortRef.current?.abort()
    }
  }, [])

  const parsedArticle: ParsedReadingImportResult | null = useMemo(() => {
    void lexiconVersion
    if (!articleRawContent.trim()) return null
    const parsed = parseReadingImportContent(articleRawContent)
    return parsed.totalSentences > 0 ? parsed : null
  }, [articleRawContent, lexiconVersion])

  const startUploadFile = async (file: File) => {
    uploadAbortRef.current?.abort()
    const controller = new AbortController()
    uploadAbortRef.current = controller

    setUploadedUrl('')
    setUploadError('')
    setUploadProgress(0)

    try {
      const uploaded = await uploadVideoToObjectStorage(storageConfig, file, {
        onProgress: (pct) => setUploadProgress(pct),
        signal: controller.signal,
      })
      if (uploadAbortRef.current === controller) {
        setUploadedUrl(uploaded.url)
      }
    } catch (uploadErr) {
      if (uploadAbortRef.current === controller && !controller.signal.aborted) {
        setUploadError(uploadErr instanceof Error ? uploadErr.message : '视频上传失败，请稍后重试')
      }
    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null
        setUploadProgress(null)
      }
    }
  }

  const handleCancelUpload = () => {
    uploadAbortRef.current?.abort()
    uploadAbortRef.current = null
    setUploadProgress(null)
  }

  const handleRemoveVideoFile = () => {
    handleCancelUpload()
    setVideoFile(null)
    setUploadedUrl('')
    setUploadError('')
  }

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    handleCancelUpload()
    setVideoFile(file)
    setUploadedUrl('')
    setUploadError('')
    if (error) setError('')

    if (!title.trim()) {
      const autoTitle = file.name.replace(/\.[^/.]+$/, '')
      if (autoTitle) setTitle(autoTitle)
    }

    // 浏览器本地读取真实时长并自动填入分/秒
    void readLocalVideoDuration(file).then((totalSec) => {
      if (!totalSec) return
      setDurationMin(String(Math.floor(totalSec / 60)))
      setDurationSec(String(totalSec % 60))
    })
  }

  const handleDeckFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setDeckError('')
    const reader = new FileReader()
    reader.onload = (event) => {
      const content = typeof event.target?.result === 'string' ? event.target.result : ''
      const parsed = parseSentenceImportContent(content, { jsonOnly: true })
      if (parsed.error || parsed.sentences.length === 0) {
        setParsedDeck(null)
        setDeckFileName('')
        setDeckError(parsed.error || '未在 JSON 文件中检测到有效句子')
        return
      }
      setParsedDeck(parsed)
      setDeckFileName(file.name)
      if (!title.trim() && parsed.meta?.name) {
        setTitle(parsed.meta.name)
      }
    }
    reader.readAsText(file)
  }

  const handleClearDeck = () => {
    setParsedDeck(null)
    setDeckFileName('')
    setDeckError('')
  }

  const handleArticleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setArticleError('')
    const reader = new FileReader()
    reader.onload = (event) => {
      const content = typeof event.target?.result === 'string' ? event.target.result : ''
      const parsed = parseReadingImportContent(content)
      if (parsed.totalSentences === 0) {
        setArticleRawContent('')
        setArticleFileName('')
        setArticleError('未在文章文件中检测到有效句子，请检查内容格式（支持纯英文或「英文 | 中文」）')
        return
      }
      setArticleRawContent(content)
      setArticleFileName(file.name)
      if (!title.trim()) {
        const stripped = file.name.replace(/\.[^.]+$/, '').trim()
        if (stripped) setTitle(stripped)
      }
    }
    reader.readAsText(file)
  }

  const handleClearArticle = () => {
    setArticleRawContent('')
    setArticleFileName('')
    setArticleError('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSaving || uploadProgress !== null) return

    let remoteUrl: string | null = null
    if (sourceMode === 'link') {
      remoteUrl = normalizeMediaUrl(linkUrl)
      if (!remoteUrl) {
        setError('请填写以 http:// 或 https:// 开头的视频链接')
        return
      }
    } else {
      if (!storageStatus.ready) {
        setError(storageStatus.reason || '请先在「偏好设置 → 对象存储」中配置阿里云 OSS 或腾讯云 COS')
        return
      }
      if (!videoFile) {
        setError('请先选择要上传的本地视频文件')
        return
      }
      if (!uploadedUrl) {
        setError(uploadError || '请先等待视频上传完成后再保存')
        return
      }
      remoteUrl = uploadedUrl
    }

    if (!title.trim()) {
      setError('请输入视频名称')
      return
    }

    const duration = parseDurationSeconds(durationMin, durationSec)
    if (!duration) {
      setError('请填写视频的实际时长（分、秒，秒数 0–59，总时长大于 0）')
      return
    }

    if (deckError) {
      setError('请先修正或移除格式有误的句库 JSON 文件')
      return
    }

    if (articleError) {
      setError('请先修正或移除格式有误的阅读文章文件')
      return
    }

    const finalScenario = category === 'dialogue' ? (customScenario.trim() || scenario) : ''
    if (category === 'dialogue' && !finalScenario) {
      setError('请选择或输入所属场景分类')
      return
    }

    const owner = contentOwnerFor(visibility)
    const now = Date.now()

    setIsSaving(true)
    setError('')

    let createdBookId: string | undefined
    let createdArticleId: string | undefined
    try {
      // 若上传了配套句库 JSON：不完整句子按需 AI 补全，完整 JSON 直接入库
      if (parsedDeck && parsedDeck.sentences.length > 0) {
        let finalSentences = parsedDeck.sentences
        if (parsedDeck.incompleteCount > 0) {
          const enriched = await enrichIncompleteSentencesWithAi(
            parsedDeck.sentences,
            parsedDeck.completeness,
            (progress) => setEnrichProgress(progress)
          )
          finalSentences = enriched.sentences
          setEnrichProgress(null)
        }

        const linkedScenario =
          category === 'phrases'
            ? '常用短语'
            : category === 'dialogue'
              ? finalScenario || '日常生活'
              : '日常生活'

        const metaId = parsedDeck.meta?.id?.trim()
        const isReservedBuiltInId = Boolean(
          metaId && DEFAULT_TRANSLATION_BOOKS.some((b) => b.id === metaId)
        )
        const bookId =
          metaId && !isReservedBuiltInId
            ? metaId
            : `radio_book_${now}_${Math.random().toString(36).slice(2, 6)}`
        const newBook: TranslationBook = {
          id: bookId,
          ...(owner !== undefined ? { accountId: owner } : {}),
          name: title.trim(),
          description:
            parsedDeck.meta?.description ||
            `配套听力视频《${title.trim()}》的翻译练习句库，共 ${finalSentences.length} 句`,
          category: 'custom',
          scenario: linkedScenario,
          isCustom: true,
          totalSentences: finalSentences.length,
          sentences: finalSentences,
          createdAt: now,
          updatedAt: now,
        }

        const bookSaved = await useTranslateStore.getState().addCustomBook(newBook, { select: false })
        if (!bookSaved) {
          setError('配套翻译句库保存失败，请稍后重试')
          return
        }
        createdBookId = bookId
      }

      // 若单独上传了配套阅读文章：按需 AI 补全缺失译文/生词音标后入库并关联
      if (parsedArticle && parsedArticle.totalSentences > 0) {
        let finalParagraphs = parsedArticle.paragraphs
        if (parsedArticle.incompleteCount > 0) {
          const enriched = await enrichReadingArticleWithAi(parsedArticle, (progress) =>
            setArticleEnrichProgress(progress)
          )
          finalParagraphs = enriched.paragraphs
          setArticleEnrichProgress(null)
        }

        const articleId = `radio_article_${now}_${Math.random().toString(36).slice(2, 6)}`
        const newArticle: ReadingArticle = {
          id: articleId,
          ...(owner !== undefined ? { accountId: owner } : {}),
          title: title.trim(),
          paragraphs: finalParagraphs,
          isCustom: true,
          createdAt: now,
          updatedAt: now,
          paragraphsLoaded: true,
        }

        const articleSaved = await saveCustomReadingArticle(newArticle)
        if (!articleSaved) {
          if (createdBookId) {
            await useTranslateStore.getState().deleteCustomBook(createdBookId)
          }
          setError('配套阅读文章保存失败，请稍后重试')
          return
        }
        createdArticleId = articleId
      }

      const newItem: RadioItem = {
        id: `custom_${now}_${Math.random().toString(36).substring(2, 6)}`,
        ...(owner !== undefined ? { accountId: owner } : {}),
        category,
        title: title.trim(),
        type: 'video',
        src: remoteUrl,
        duration,
        scenario: finalScenario,
        ...(createdBookId ? { translationBookId: createdBookId } : {}),
        ...(createdArticleId ? { readingArticleId: createdArticleId } : {}),
        createdAt: now,
        playCount: 0,
      }

      const saved = await onAddItem(newItem)
      if (!saved) {
        // 视频保存失败时回滚已创建的配套句库与文章，避免产生孤立数据
        if (createdBookId) {
          await useTranslateStore.getState().deleteCustomBook(createdBookId)
        }
        if (createdArticleId) {
          await deleteCustomReadingArticle(createdArticleId)
        }
        setError('保存失败，请稍后重试')
        return
      }
      onClose()
    } catch (err) {
      // 任意步骤抛出异常时，回滚已创建的配套句库与文章，避免残留孤立数据
      if (createdBookId) {
        await useTranslateStore.getState().deleteCustomBook(createdBookId).catch(() => {})
      }
      if (createdArticleId) {
        await deleteCustomReadingArticle(createdArticleId).catch(() => {})
      }
      console.warn('[radio] failed to save item with attachments:', err)
      setError(err instanceof Error ? err.message : '保存失败，请稍后重试')
    } finally {
      setEnrichProgress(null)
      setArticleEnrichProgress(null)
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-fadeIn select-none">
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-sidebar border border-border shadow-xl overflow-hidden">
        {/* 顶部标题栏 */}
        <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-border/60">
          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <Link2 className="size-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">添加自定义视频</h3>
              <p className="text-xs text-muted-foreground">填写视频链接，保存后即可在列表播放</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* 表单内容区 */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4 custom-scrollbar">
          {error && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 所属模块选择 */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              所属模块
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  disabled={isSaving}
                  onClick={() => {
                    setCategory(cat)
                    if (error) setError('')
                  }}
                  className={`h-9 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${category === cat
                    ? 'bg-primary/20 border-primary text-primary'
                    : 'bg-card/60 border-border/60 text-muted-foreground hover:text-foreground'
                    }`}
                >
                  {RADIO_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          {/* 视频来源：保留「填写视频链接」并新增「直传到对象存储」 */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold text-foreground">
                {sourceMode === 'link' ? '视频链接' : '上传视频文件'}{' '}
                <span className="text-primary">*</span>
              </label>

              <div className="inline-flex rounded-lg border border-border p-0.5 bg-card/50">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setSourceMode('link')
                    if (error) setError('')
                  }}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                    sourceMode === 'link'
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Link2 className="size-3" />
                  <span>填写链接</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setSourceMode('upload')
                    if (error) setError('')
                  }}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                    sourceMode === 'upload'
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <CloudUpload className="size-3" />
                  <span>上传到 OSS / COS</span>
                </button>
              </div>
            </div>

            {sourceMode === 'link' ? (
              <>
                <div className="relative">
                  <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                  <input
                    type="url"
                    value={linkUrl}
                    disabled={isSaving}
                    onChange={(e) => {
                      setLinkUrl(e.target.value)
                      if (error) setError('')
                    }}
                    placeholder="https://example.com/video.mp4"
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-card border border-border text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/20 disabled:opacity-60"
                  />
                </div>
                <p className="mt-1.5 text-[12px] text-muted-foreground">
                  {isCloudSignedIn()
                    ? '支持 MP4 / WebM / MOV 直链地址，保存后写入云端数据库。'
                    : '支持 MP4 / WebM / MOV 直链地址，需以 http:// 或 https:// 开头。'}
                </p>
              </>
            ) : !storageStatus.ready ? (
              <div className="p-3.5 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/[0.06] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">尚未配置对象存储</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    请先配置自己的阿里云 OSS 或腾讯云 COS 凭据（仅存本机浏览器）。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(true, 'storage')}
                  className="shrink-0 inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  <Settings className="size-3.5" />
                  <span>去配置</span>
                </button>
              </div>
            ) : (
              <div>
                <input
                  id={videoFileInputId}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                  onChange={handleVideoFileChange}
                  disabled={isSaving}
                  className="hidden"
                />

                {!videoFile ? (
                  <label
                    htmlFor={videoFileInputId}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-dashed border-border hover:border-primary/60 bg-card/50 hover:bg-card transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <CloudUpload className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">
                          点击选择本地视频文件（直传至 {storageMeta.name}）
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          支持 MP4 / WebM / MOV，选文件后自动读取时长与名称
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted text-xs text-foreground font-medium">
                      <Upload className="size-3" />
                      <span>选择</span>
                    </span>
                  </label>
                ) : (
                  <div className="p-3 rounded-xl border border-primary/30 bg-primary/[0.06] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Film className="size-4 text-primary shrink-0" />
                        <span className="text-xs font-medium text-foreground truncate">
                          {videoFile.name}
                        </span>
                        <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono">
                          {formatFileSize(videoFile.size)}
                        </span>
                      </div>
                      {uploadProgress !== null ? (
                        <button
                          type="button"
                          onClick={handleCancelUpload}
                          className="shrink-0 text-[11px] text-muted-foreground hover:text-destructive cursor-pointer"
                        >
                          取消上传
                        </button>
                      ) : !isSaving && (
                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          {!uploadedUrl && (
                            <button
                              type="button"
                              onClick={() => void startUploadFile(videoFile)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors cursor-pointer"
                            >
                              <CloudUpload className="size-3" />
                              <span>{uploadError ? '重新上传' : '确认上传'}</span>
                            </button>
                          )}
                          <label htmlFor={videoFileInputId} className="text-primary hover:underline cursor-pointer">
                            更换
                          </label>
                          <button
                            type="button"
                            onClick={handleRemoveVideoFile}
                            className="text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            移除
                          </button>
                        </div>
                      )}
                    </div>

                    {uploadProgress !== null ? (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full bg-primary transition-[width] duration-150"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-primary font-mono">
                          正在直传至 {storageMeta.name}… {uploadProgress}%（上传中可继续填写下方信息）
                        </p>
                      </div>
                    ) : uploadedUrl ? (
                      <p className="text-[11px] text-emerald-500 flex items-center gap-1 truncate">
                        <Check className="size-3 shrink-0" />
                        <span className="truncate">
                          已上传至 {storageMeta.name}，填写信息后点「保存」入库
                        </span>
                      </p>
                    ) : uploadError ? (
                      <p className="text-[11px] text-destructive flex items-center gap-1">
                        <AlertCircle className="size-3 shrink-0" />
                        <span>{uploadError}</span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        文件已选中，核对无误后点击右侧「确认上传」直传至 {storageMeta.name}。
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 保存为 + 视频时长 并排展示，紧凑省空间 */}
          <div className="flex flex-wrap items-start gap-x-8 gap-y-3">
            <CloudVisibilityField value={visibility} onChange={setVisibility} label="资料归属" />

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-foreground">
                视频时长 <span className="text-primary">*</span>
              </label>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={durationMin}
                  onChange={(e) => setDurationMin(e.target.value)}
                  placeholder="0"
                  aria-label="分钟"
                  className="w-20 h-9 px-3 rounded-xl bg-card border border-border text-xs sm:text-sm text-foreground focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/20"
                />
                <span>分</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  value={durationSec}
                  onChange={(e) => setDurationSec(e.target.value)}
                  placeholder="0"
                  aria-label="秒"
                  className="w-20 h-9 px-3 rounded-xl bg-card border border-border text-xs sm:text-sm text-foreground focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/20"
                />
                <span>秒</span>
              </div>
              <p className="text-xs text-muted-foreground">
                视频链接无法自动读取时长，请填写实际时长。
              </p>
            </div>
          </div>

          {/* 视频名称 */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              视频名称 <span className="text-primary">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：机场值机与安检实录"
              className="w-full h-9 px-3 rounded-xl bg-card border border-border text-xs sm:text-sm text-foreground focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/20"
            />
          </div>

          {/* 配套翻译句库（可选 · 仅上传 JSON 文件） */}
          <div className="pt-3 border-t border-border/60">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-foreground">
                配套翻译句库 <span className="text-muted-foreground font-normal">（可选 · JSON）</span>
              </label>
              {parsedDeck && (
                <button
                  type="button"
                  onClick={handleClearDeck}
                  disabled={isSaving}
                  className="text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer disabled:opacity-50"
                >
                  移除文件
                </button>
              )}
            </div>

            <input
              id={deckFileInputId}
              type="file"
              accept=".json,application/json"
              onChange={handleDeckFileChange}
              disabled={isSaving}
              className="hidden"
            />

            {!parsedDeck ? (
              <label
                htmlFor={deckFileInputId}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-dashed border-border hover:border-primary/60 bg-card/50 hover:bg-card transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <FileJson className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">
                      点击选择句库 JSON 文件
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      上传后自动与该视频联动，播放页可直接「去练翻译」；不选则不上传
                    </p>
                  </div>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted text-xs text-foreground font-medium">
                  <Upload className="size-3" />
                  <span>选择</span>
                </span>
              </label>
            ) : (
              <div className="p-3 rounded-xl border border-primary/30 bg-primary/[0.06] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileJson className="size-4 text-primary shrink-0" />
                    <span className="text-xs font-medium text-foreground truncate">{deckFileName}</span>
                    <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono">
                      {parsedDeck.sentences.length} 句
                    </span>
                  </div>
                  <label
                    htmlFor={deckFileInputId}
                    className="shrink-0 text-[11px] text-primary hover:underline cursor-pointer"
                  >
                    重新选择
                  </label>
                </div>

                {parsedDeck.incompleteCount === 0 ? (
                  <p className="text-[11px] text-emerald-500 flex items-center gap-1">
                    <Check className="size-3 shrink-0" />
                    <span>检测到完整 JSON 句库结构，保存时将直接入库（无需 AI 处理）</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-amber-500 flex items-center gap-1">
                    <Sparkles className="size-3 shrink-0" />
                    <span>
                      {isAiConfigured
                        ? `其中 ${parsedDeck.incompleteCount} 句结构不完整，保存时将自动调用 AI 补全核心词与语法`
                        : `其中 ${parsedDeck.incompleteCount} 句缺少完整语法标注（未配置 AI，将按基础规则直接入库）`}
                    </span>
                  </p>
                )}
              </div>
            )}

            {deckError && (
              <p className="mt-1.5 text-xs text-destructive flex items-center gap-1.5">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{deckError}</span>
              </p>
            )}
          </div>

          {/* 配套阅读文章（可选 · 仅单独上传文本文件，不上传则不关联） */}
          <div className="pt-3 border-t border-border/60">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-foreground">
                配套阅读文章 <span className="text-muted-foreground font-normal">（可选 · TXT / MD）</span>
              </label>
              {parsedArticle && (
                <button
                  type="button"
                  onClick={handleClearArticle}
                  disabled={isSaving}
                  className="text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer disabled:opacity-50"
                >
                  移除文件
                </button>
              )}
            </div>

            <input
              id={articleFileInputId}
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              onChange={handleArticleFileChange}
              disabled={isSaving}
              className="hidden"
            />

            {!parsedArticle ? (
              <label
                htmlFor={articleFileInputId}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-dashed border-border hover:border-primary/60 bg-card/50 hover:bg-card transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <FileText className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">
                      点击选择文章文本文件（支持纯英文或「英文 | 中文」）
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      上传后自动生成双语阅读文章并与该视频关联，播放页可直接「去读文章」；不选则不关联
                    </p>
                  </div>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted text-xs text-foreground font-medium">
                  <Upload className="size-3" />
                  <span>选择</span>
                </span>
              </label>
            ) : (
              <div className="p-3 rounded-xl border border-primary/30 bg-primary/[0.06] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="size-4 text-primary shrink-0" />
                    <span className="text-xs font-medium text-foreground truncate">{articleFileName}</span>
                    <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono">
                      {parsedArticle.paragraphs.length} 段 · {parsedArticle.totalSentences} 句
                    </span>
                  </div>
                  <label
                    htmlFor={articleFileInputId}
                    className="shrink-0 text-[11px] text-primary hover:underline cursor-pointer"
                  >
                    重新选择
                  </label>
                </div>

                {parsedArticle.incompleteCount === 0 ? (
                  <p className="text-[11px] text-emerald-500 flex items-center gap-1">
                    <Check className="size-3 shrink-0" />
                    <span>音标与中文译文均已完备，保存时将直接入库（无需 AI 处理）</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-amber-500 flex items-center gap-1">
                    <Sparkles className="size-3 shrink-0" />
                    <span>
                      {isAiConfigured
                        ? `其中 ${parsedArticle.incompleteCount} 句缺少中文译文或生词音标，保存时将自动调用 AI 补全`
                        : `其中 ${parsedArticle.incompleteCount} 句缺少中文译文或生词音标（未配置 AI，将按现有内容直接入库）`}
                    </span>
                  </p>
                )}
              </div>
            )}

            {articleError && (
              <p className="mt-1.5 text-xs text-destructive flex items-center gap-1.5">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{articleError}</span>
              </p>
            )}
          </div>

          {/* 场景分类：仅「场景对话」可填；放最底部以 invisible 占位，切换 Tab 既无中间空洞也不改变弹框高度 */}
          <div
            className={category === 'dialogue' ? undefined : 'invisible pointer-events-none'}
            aria-hidden={category !== 'dialogue'}
          >
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              所属场景分类 <span className="text-primary">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {COMMON_SCENARIOS.map((sc) => (
                <button
                  type="button"
                  key={sc}
                  tabIndex={category === 'dialogue' ? 0 : -1}
                  onClick={() => {
                    setScenario(sc)
                    setCustomScenario('')
                    if (error) setError('')
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer border ${scenario === sc && !customScenario
                    ? 'bg-primary/20 border-primary text-primary font-semibold'
                    : 'bg-card/60 border-border/60 text-muted-foreground hover:text-foreground'
                    }`}
                >
                  {sc}
                </button>
              ))}
            </div>
            <input
              type="text"
              tabIndex={category === 'dialogue' ? 0 : -1}
              value={customScenario}
              onChange={(e) => {
                setCustomScenario(e.target.value)
                if (error) setError('')
              }}
              placeholder="或者输入自定义场景名称..."
              className="w-full h-8 px-3 rounded-xl bg-card border border-border/80 text-xs text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary/60"
            />
          </div>
        </form>

        {/* 底部按钮区 */}
        <div className="shrink-0 flex items-center justify-end gap-3 px-6 py-3.5 border-t border-border/60 bg-muted/20">
          <button
            type="button"
            onClick={() => {
              handleCancelUpload()
              onClose()
            }}
            disabled={isSaving}
            className="px-4 py-2 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={(e) => void handleSubmit(e)}
            disabled={isSaving || uploadProgress !== null || (sourceMode === 'upload' && !uploadedUrl)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {uploadProgress !== null ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>上传视频 {uploadProgress}%…</span>
              </>
            ) : isSaving ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>
                  {enrichProgress
                    ? `AI 补全句库 (${enrichProgress.done}/${enrichProgress.total})…`
                    : articleEnrichProgress
                      ? `AI 补全文章 (${articleEnrichProgress.done}/${articleEnrichProgress.total})…`
                      : '保存中…'}
                </span>
              </>
            ) : (
              <>
                <Check className="size-3.5" />
                <span>保存</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
