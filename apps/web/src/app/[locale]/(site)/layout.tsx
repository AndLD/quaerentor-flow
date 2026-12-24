import { CONTENT_KEY } from '@quaerentor/contracts'
import type { JSX, ReactNode } from 'react'
import { SiteShell } from '@/components/shell/site-shell'
import { readContentAccessOf } from '@/lib/site/content'
import { readSupportUrl } from '@/lib/site/support-link'

export default async function SiteLayout({ children }: { children: ReactNode }): Promise<JSX.Element> {
  const [supportUrl, botsLibrary] = await Promise.all([readSupportUrl(), readContentAccessOf(CONTENT_KEY.BotsLibrary)])
  return (
    <SiteShell supportUrl={supportUrl} botsLibrary={botsLibrary !== null}>
      {children}
    </SiteShell>
  )
}
