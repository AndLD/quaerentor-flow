import type { JSX, ReactNode } from 'react'
import { SiteShell } from '@/components/shell/site-shell'

export default function SiteLayout({ children }: { children: ReactNode }): JSX.Element {
  return <SiteShell>{children}</SiteShell>
}
