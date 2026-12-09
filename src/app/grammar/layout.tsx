import { breadcrumbJsonLd, buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata('/grammar')

const jsonLd = breadcrumbJsonLd([
  { name: '首页', path: '/' },
  { name: '英语语法', path: '/grammar' },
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
