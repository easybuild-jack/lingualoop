import { buildPageMetadata } from '@/lib/seo'

export const metadata = buildPageMetadata('/speaking')

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}

