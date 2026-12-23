import type { MetadataRoute } from 'next'
import { readSearchSettings, sitemapOf } from '@/lib/site/search'

/** `/sitemap.xml` (task 14.13): the public pages in both languages, and nothing unless the deployment names the site's address. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapOf(await readSearchSettings())
}
