import { breadcrumbJsonLd, buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata('/phonetics/learn')

const jsonLd = breadcrumbJsonLd([
  { name: '首页', path: '/' },
  { name: '音标与发音', path: '/phonetics' },
  { name: '音标学习', path: '/phonetics/learn' },
])

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      {children}
    </>
  )
}
