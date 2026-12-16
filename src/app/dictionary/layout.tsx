import { buildPageMetadata, SEO_ROUTES } from '@/lib/seo'
import { RouteBreadcrumb } from '@/components/seo/RouteBreadcrumb'

export const metadata = buildPageMetadata('/dictionary')

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RouteBreadcrumb items={[{ name: SEO_ROUTES['/dictionary'].name, path: '/dictionary' }]} />
      {children}
    </>
  )
}
