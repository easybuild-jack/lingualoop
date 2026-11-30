'use client'

import React, { useState, useId, useMemo } from 'react'
import {
  X,
  Upload,
  Check,
  AlertCircle,
  HelpCircle,
  Sparkles,
  BookPlus,
  Loader2,
} from 'lucide-react'
import {
  parseSentenceImportContent,
  enrichIncompleteSentencesWithAi,
} from '@/lib/sentenceImport'
import { useTranslateStore } from '@/store/useTranslateStore'
import { useAiAssistantStore } from '@/store/useAiAssistantStore'
import type { TranslationBook } from '@/types'
import { DEFAULT_TRANSLATION_BOOKS } from '@/resources/translateData'
import { CloudVisibilityField } from '@/components/cloud/VisibilityPicker'
import { contentOwnerFor, type ContentVisibility } from '@/core/cloud/visibility'

const SAMPLE_TEXT = `The sun rises in the east. | 太阳从东方升起。
Practice makes perfect. | 熟能生巧。
Actions speak louder than words. | 行动胜于言辞。
She loves reading novels on rainy afternoons. | 她喜欢在下雨的午后阅读小说。
Where there is a will, there is a way. | 有志者事竟成。`

export function TranslateImportModal() {
  const { isImportModalOpen, setImportModalOpen, addCustomBook } = useTranslateStore()
  const [bookName, setBookName] = useState('')
  const [selectedScenario, setSelectedScenario] = useState('日常生活')
  const [rawText, setRawText] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [visibility, setVisibility] = useState<ContentVisibility>('personal')
  const [isSaving, setIsSaving] = useState(false)
  const [enrichProgress, setEnrichProgress] = useState<{ done: number; total: number } | null>(null)
  const fileInputId = useId()
  const aiConfig = useAiAssistantStore((s) => s.aiConfig)
  const isAiConfigured = aiConfig.enabled !== false && Boolean(aiConfig.apiKey?.trim())

  // 实时解析统计（兼容 JSON 完整/半完整句库 与 传统纯文本/CSV）
  const parsedResult = useMemo(() => parseSentenceImportContent(rawText), [rawText])
  const parsedSentences = parsedResult.sentences

  if (!isImportModalOpen) return null

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      if (content) {
        setRawText(content)
        setErrorMsg('')
        const preview = parseSentenceImportContent(content)
        if (!bookName) {
          const autoName = preview.meta?.name || file.name.replace(/\.[^/.]+$/, '')
          setBookName(autoName)
        }
        if (preview.meta?.scenario) {
          const allowed = ['常用短语', '日常生活', '职场商务', '旅游出行', '餐饮美食', '购物消费', '工作常用']
          if (allowed.includes(preview.meta.scenario)) {
            setSelectedScenario(preview.meta.scenario)
          }
        }
      }
    }
    reader.readAsText(file)
  }

  const handleFillSample = () => {
    setRawText(SAMPLE_TEXT)
    if (!bookName) {
      setBookName('经典英文谚语与日常表达')
    }
    setErrorMsg('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSaving) return
    if (parsedResult.error) {
      setErrorMsg(parsedResult.error)
      return
    }
    if (!parsedSentences.length) {
      setErrorMsg('未检测到有效的句子，请检查格式后重试')
      return
    }

    const finalName =
      bookName.trim() ||
      parsedResult.meta?.name ||
      `自定义练习句集 (${new Date().toLocaleDateString()})`

    setIsSaving(true)
    setErrorMsg('')
    try {
      // 完整 JSON 直接入库，不完整句子按需调用 AI 补全核心词与语法
      let finalSentences = parsedSentences
      if (parsedResult.incompleteCount > 0) {
        const enriched = await enrichIncompleteSentencesWithAi(
          parsedSentences,
          parsedResult.completeness,
          (progress) => setEnrichProgress(progress)
        )
        finalSentences = enriched.sentences
        setEnrichProgress(null)
      }

      const owner = contentOwnerFor(selectedScenario === '工作常用' ? 'personal' : visibility)
      const now = Date.now()
      const metaId = parsedResult.meta?.id?.trim()
      const isReservedBuiltInId = Boolean(
        metaId && DEFAULT_TRANSLATION_BOOKS.some((b) => b.id === metaId)
      )
      const bookId = metaId && !isReservedBuiltInId ? metaId : `custom_book_${now}`
      const newBook: TranslationBook = {
        id: bookId,
        ...(owner !== undefined ? { accountId: owner } : {}),
        name: finalName,
        description:
          parsedResult.meta?.description ||
          `用户自主导入的练习题库，共 ${finalSentences.length} 句`,
        category: 'custom',
        scenario: selectedScenario,
        isCustom: true,
        totalSentences: finalSentences.length,
        sentences: finalSentences,
        createdAt: now,
        updatedAt: now,
      }

      if (!(await addCustomBook(newBook))) {
        setErrorMsg('保存到数据库失败，请稍后重试')
        return
      }
      setImportModalOpen(false)
      setRawText('')
      setBookName('')
      setErrorMsg('')
    } finally {
      setEnrichProgress(null)
      setIsSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-fadeIn overflow-y-auto custom-scrollbar"
    >
      <div className="relative w-full max-w-2xl rounded-xl bg-sidebar border border-border shadow-xl overflow-hidden flex flex-col max-h-[90vh] my-auto">
        {/* 顶部标题栏 */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <BookPlus className="size-4 text-muted-foreground" />
            <div>
              <h2 className="text-base font-semibold tracking-tight text-foreground">导入自定义练习语句</h2>
              <p className="text-xs text-muted-foreground">
                支持纯文本粘贴或上传文件，一键打造专属翻译题库
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setImportModalOpen(false)}
            disabled={isSaving}
            className="size-8 rounded-md inline-flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* 表单内容 */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
          {/* 句库名称与场景归属 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                题库名称 (可选)
              </label>
              <input
                type="text"
                value={bookName}
                onChange={(e) => setBookName(e.target.value)}
                placeholder="例如：新概念英语第三册、考研长难句..."
                className="w-full h-9 px-3 rounded-md bg-transparent border border-border focus:border-primary focus:outline-none text-sm text-foreground placeholder:text-muted-foreground/60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                所属场景分类
              </label>
              <select
                value={selectedScenario}
                onChange={(e) => setSelectedScenario(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-sidebar border border-border focus:border-primary focus:outline-none text-sm text-foreground cursor-pointer"
              >
                <option value="常用短语">常用短语</option>
                <option value="日常生活">日常生活</option>
                <option value="职场商务">职场商务</option>
                <option value="旅游出行">旅游出行</option>
                <option value="餐饮美食">餐饮美食</option>
                <option value="购物消费">购物消费</option>
                <option value="工作常用">工作常用</option>
              </select>
            </div>
          </div>

          {selectedScenario !== '工作常用' && (
            <CloudVisibilityField value={visibility} onChange={setVisibility} label="资料归属" />
          )}

          {/* 文本内容输入与文件上传 */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                粘贴句子文本 (一行一句，英文与中文以竖线 | 分隔)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleFillSample}
                  className="text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="size-3" />
                  <span>填入示例</span>
                </button>
                <span className="text-muted-foreground/40 text-xs">|</span>
                <label
                  htmlFor={fileInputId}
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="size-3" />
                  <span>选择文件 (.json/.txt/.csv)</span>
                </label>
                <input
                  id={fileInputId}
                  type="file"
                  accept=".json,.txt,.csv,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            </div>

            <textarea
              rows={8}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value)
                setErrorMsg('')
              }}
              disabled={isSaving}
              placeholder={`支持 JSON（完整句库对象或句子数组）或纯文本：\nThe quick brown fox jumps over the lazy dog. | 敏捷的棕色狐狸跃过了懒狗。\nKnowledge is power. | 知识就是力量。`}
              className="w-full p-3 rounded-md bg-transparent border border-border focus:border-primary focus:outline-none text-xs sm:text-sm font-mono leading-relaxed text-foreground placeholder:text-muted-foreground/50 resize-none custom-scrollbar disabled:opacity-60"
            />
          </div>

          {/* 解析统计与预览 */}
          {parsedSentences.length > 0 && (
            <div className="text-xs text-primary space-y-1">
              <div className="flex items-center gap-1.5 font-medium">
                <Check className="size-3.5" />
                <span>
                  成功识别 {parsedSentences.length} 条练习语句
                  {parsedResult.format === 'json' ? '（JSON 格式）' : ''}
                </span>
              </div>
              {parsedResult.incompleteCount === 0 ? (
                <p className="text-[12px] text-emerald-500">
                  数据结构完整，保存时将直接入库（无需 AI 补全）
                </p>
              ) : (
                <p className="text-[12px] text-amber-500">
                  {isAiConfigured
                    ? `其中 ${parsedResult.incompleteCount} 句缺少完整语法/核心词标注，保存时将自动调用 AI 补全`
                    : `其中 ${parsedResult.incompleteCount} 句缺少完整语法标注（未配置 AI，将按基础规则直接入库）`}
                </p>
              )}
              <p className="text-[12px] text-muted-foreground truncate">
                首句预览：{parsedSentences[0].sentenceEn} ({parsedSentences[0].sentenceZh})
              </p>
            </div>
          )}

          {(errorMsg || parsedResult.error) && (
            <div className="text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMsg || parsedResult.error}</span>
            </div>
          )}

          {/* 说明贴士 */}
          <div className="text-[12px] text-muted-foreground pt-3 border-t border-dashed border-border space-y-1">
            <p className="font-medium text-foreground flex items-center gap-1">
              <HelpCircle className="size-3" />
              <span>支持的格式</span>
            </p>
            <p>1. JSON 句库：完整句库对象（含 <code>sentences</code>）或句子数组，结构完整时直接入库无需 AI</p>
            <p>2. 竖线分隔：<code>英文句子 | 中文翻译</code>（不完整数据已配 AI 时自动补全语法与核心词）</p>
            <p>3. 制表符/破折号/CSV：<code>英文句子 ---- 中文翻译</code>、Tab 或逗号分隔文本</p>
          </div>
        </form>

        {/* 底部按钮栏 */}
        <div className="flex items-center justify-end gap-2 px-6 py-3 border-t border-border">
          <button
            type="button"
            onClick={() => setImportModalOpen(false)}
            disabled={isSaving}
            className="h-8 px-3 rounded-md text-[14px] hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!parsedSentences.length || Boolean(parsedResult.error) || isSaving}
            className={`h-8 px-3 rounded-md text-[14px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
              parsedSentences.length && !parsedResult.error && !isSaving
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-muted text-muted-foreground/50 cursor-not-allowed'
            }`}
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
                <span>保存并立即练习</span>
                {parsedSentences.length > 0 && (
                  <span className="text-[12px] font-mono opacity-70">
                    {parsedSentences.length}
                  </span>
                )}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
