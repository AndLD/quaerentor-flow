import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { AREA_PATH, type AreaPath } from '@/lib/session/areas'
import { SidebarShell } from './sidebar-shell'
import { UserBar } from './user-bar'

/** The namespace of each area's texts, and the pages of its sidebar: the path after the area's own, and the key of its label. */
const AREA_PAGES = {
  [AREA_PATH.Cabinet]: {
    texts: 'Cabinet',
    pages: [
      { path: '', label: 'overview' },
      { path: '/bots', label: 'bots' },
      { path: '/settings', label: 'settings' },
      { path: '/settings/security', label: 'security' }
    ]
  },
  [AREA_PATH.Admin]: { texts: 'Admin', pages: [{ path: '', label: 'overview' }] }
} as const

/** The frame of an area for a signed-in person: its sidebar, and in the header the email and the way out. */
export function AreaShell({
  area,
  email,
  children
}: {
  area: AreaPath
  email: string | null
  children: ReactNode
}): JSX.Element {
  const { texts, pages } = AREA_PAGES[area]
  const t = useTranslations(texts)
  return (
    <SidebarShell
      title={t('title')}
      items={pages.map(({ path, label }) => ({ href: `${area}${path}`, label: t(label) }))}
      userBar={<UserBar email={email} />}
    >
      {children}
    </SidebarShell>
  )
}
