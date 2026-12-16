import { buildPageMetadata, SEO_ROUTES } from '@/lib/seo'
import { RouteBreadcrumb } from '@/components/seo/RouteBreadcrumb'

export const metadata = buildPageMetadata('/translate')

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RouteBreadcrumb items={[{ name: SEO_ROUTES['/translate'].name, path: '/translate' }]} />
      {children}
    </>
  )
}
