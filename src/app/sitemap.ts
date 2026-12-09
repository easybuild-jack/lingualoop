import type { MetadataRoute } from 'next'
import { SITE_LAST_MODIFIED, sitemapEntries } from '@/lib/seo'

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries(SITE_LAST_MODIFIED)
}
