import type { MetadataRoute } from 'next'
import { readVisibleContentPaths } from '@/lib/site/content'
import { readSearchSettings, sitemapOf } from '@/lib/site/search'

/**
 * `/sitemap.xml` (task 14.13): the public pages in both languages, and nothing unless the deployment names the site's address. The pages of
 * the content that can be hidden (14.14) are asked of the API at every request, as a visitor with no session, so that what an admin hides leaves it at once.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const settings = await readSearchSettings()
  return sitemapOf(settings, settings === null ? [] : await readVisibleContentPaths())
}
