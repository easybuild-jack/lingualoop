import { buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata('/login')

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}

