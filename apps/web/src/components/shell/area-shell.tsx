import type { Permission } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { ADMIN_PAGES, type AdminPage, isOpenTo } from '@/lib/admin/pages'
import { AREA_PATH, type AreaPath } from '@/lib/session/areas'
import { SidebarShell } from './sidebar-shell'
import { UserBar } from './user-bar'

/** The namespace of each area's texts, and the pages of its sidebar: the path after the area's own, and the key of its label. */
const AREA_PAGES: Readonly<Record<AreaPath, { texts: 'Cabinet' | 'Admin'; pages: readonly AdminPage[] }>> = {
  [AREA_PATH.Cabinet]: {
    texts: 'Cabinet',
    pages: [
      { path: '', label: 'overview', permissions: [] },
      { path: '/bots', label: 'bots', permissions: [] },
      { path: '/settings', label: 'settings', permissions: [] },
      { path: '/settings/security', label: 'security', permissions: [] }
    ]
  },
  [AREA_PATH.Admin]: { texts: 'Admin', pages: ADMIN_PAGES }
}

/** The frame of an area for a signed-in person: its sidebar, and in the header the email and the way out. */
export function AreaShell({
  area,
  email,
  permissions = [],
  children
}: {
  area: AreaPath
  email: string | null
  /** What the admin holds: the admin area shows the pages of these only. */
  permissions?: readonly Permission[]
  children: ReactNode
}): JSX.Element {
  const { texts, pages: all } = AREA_PAGES[area]
  const pages = all.filter((page) => isOpenTo(page, permissions))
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
