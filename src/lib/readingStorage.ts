/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import { DEFAULT_READING_ARTICLES, type ReadingArticle } from '@/resources/readingData'
import { isCloudMode } from '@/core/cloud/config'
import { reportCloudError } from '@/core/cloud/notices'
import { getRepositories } from '@/db/repository'

export const READING_STORAGE_KEY = 'lingualoop_reading_articles_v1'

/** 判断是否为代码内置示例文章（示例文章不可删除） */
export function isBuiltInReadingArticle(articleId: string): boolean {
  return DEFAULT_READING_ARTICLES.some((article) => article.id === articleId)
}

/** 从 localStorage 读取本地模式下的自定义阅读文章 */
export function loadLocalCustomReadingArticles(): ReadingArticle[] {
  if (typeof window === 'undefined') return []
  try {
    const saved = localStorage.getItem(READING_STORAGE_KEY)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    if (!Array.isArray(parsed)) return []
    return (parsed as ReadingArticle[]).filter((article) => Boolean(article?.isCustom))
  } catch {
    return []
  }
}

/** 将自定义文章列表持久化到 localStorage（自动剔除内置示例） */
export function saveLocalCustomReadingArticles(articles: ReadingArticle[]): void {
  if (typeof window === 'undefined') return
  try {
    const customOnly = articles.filter((article) => Boolean(article?.isCustom))
    localStorage.setItem(READING_STORAGE_KEY, JSON.stringify(customOnly))
  } catch {
    // ignore storage errors
  }
}

/** 判断本地模式（含内置示例）中是否存在指定 id 的文章 */
export function hasLocalReadingArticle(articleId: string): boolean {
  if (isBuiltInReadingArticle(articleId)) return true
  return loadLocalCustomReadingArticles().some((article) => article.id === articleId)
}

/**
 * 跨模块保存单篇自定义阅读文章（如听力上传页同步保存配套文章）。
 * - 云模式：写入 Supabase `reading_articles`
 * - 本地模式：写入 localStorage
 */
export async function saveCustomReadingArticle(article: ReadingArticle): Promise<boolean> {
  if (isCloudMode()) {
    try {
      await getRepositories().reading.putArticle(article)
      return true
    } catch (error) {
      console.warn('[reading] failed to save custom article:', error)
      reportCloudError(error, '保存配套阅读文章')
      return false
    }
  }

  const current = loadLocalCustomReadingArticles()
  const next = [article, ...current.filter((item) => item.id !== article.id)]
  saveLocalCustomReadingArticles(next)
  return true
}

/**
 * 跨模块删除单篇自定义阅读文章（如听力删除时级联删除关联文章，或上传失败回滚）。
 */
export async function deleteCustomReadingArticle(articleId: string): Promise<boolean> {
  if (!articleId || isBuiltInReadingArticle(articleId)) return false

  if (isCloudMode()) {
    try {
      await getRepositories().reading.deleteArticle(articleId)
      return true
    } catch (error) {
      console.warn('[reading] failed to delete custom article:', error)
      reportCloudError(error, '删除配套阅读文章')
      return false
    }
  }

  const current = loadLocalCustomReadingArticles()
  const next = current.filter((item) => item.id !== articleId)
  saveLocalCustomReadingArticles(next)
  return true
}

