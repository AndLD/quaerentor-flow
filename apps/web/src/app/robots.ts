import type { MetadataRoute } from 'next'
import { readSearchSettings, robotsOf } from '@/lib/site/search'

/** `/robots.txt` (task 14.13): closed to every engine unless the deployment names the site's address. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  return robotsOf(await readSearchSettings())
}
