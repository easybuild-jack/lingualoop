import React from 'react'
import { breadcrumbJsonLd } from '@/lib/seo'

interface RouteBreadcrumbProps {
  items: Array<{ name: string; path: string }>
}

/** 服务端输出 BreadcrumbList 结构化数据，供二级页面 layout 复用 */
export function RouteBreadcrumb({ items }: RouteBreadcrumbProps) {
  const data = breadcrumbJsonLd([{ name: '首页', path: '/' }, ...items])
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}

