import type { JSX, ReactNode } from 'react'
import { SiteShell } from '@/components/shell/site-shell'
import { readSupportUrl } from '@/lib/site/support-link'

export default async function SiteLayout({ children }: { children: ReactNode }): Promise<JSX.Element> {
  return <SiteShell supportUrl={await readSupportUrl()}>{children}</SiteShell>
}
