import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: { absolute: '学习页预览 | LinguaLoop' },
  alternates: { canonical: '/learn-preview' },
  robots: { index: false, follow: false },
}

export default function LearnPreviewLayout({ children }: { children: React.ReactNode }) {
  return children
}

