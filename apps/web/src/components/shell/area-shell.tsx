import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { AREA_PATH, type AreaPath } from '@/lib/session/areas'
import { SidebarShell } from './sidebar-shell'
import { UserBar } from './user-bar'

/** The namespace of each area's texts. */
const AREA_TEXTS = { [AREA_PATH.Cabinet]: 'Cabinet', [AREA_PATH.Admin]: 'Admin' } as const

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
  const t = useTranslations(AREA_TEXTS[area])
  return (
    <SidebarShell title={t('title')} items={[{ href: area, label: t('overview') }]} userBar={<UserBar email={email} />}>
      {children}
    </SidebarShell>
  )
}
