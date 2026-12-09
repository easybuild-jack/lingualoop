import { breadcrumbJsonLd, buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata('/roots')

const jsonLd = breadcrumbJsonLd([
  { name: '首页', path: '/' },
  { name: '词根词缀', path: '/roots' },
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
