import type { Account, Permission } from '@quaerentor/contracts'
import { BotIcon, LayoutDashboardIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { ADMIN_GROUP_PARENT, ADMIN_PAGES, type AdminGroup, type AdminPage, isOpenTo } from '@/lib/admin/pages'
import { AREA_PATH, type AreaPath } from '@/lib/session/areas'
import { timeZoneName } from '@/lib/settings/time-zones'
import { HeaderSearch } from '@/components/finder/header-search'
import { LibraryLink } from '@/components/bots-library/library-link'
import { NotificationBell } from '@/components/notifications/notification-bell'
import { type NavigationGroup, SidebarShell } from './sidebar-shell'
import { type MenuAccount, UserMenu } from './user-menu'

/** The namespace of each area's texts, and the pages of its sidebar: the path after the area's own, and the key of its label. */
const AREA_PAGES: Readonly<Record<AreaPath, { texts: 'Cabinet' | 'Admin'; pages: readonly AdminPage[] }>> = {
  [AREA_PATH.Cabinet]: {
    texts: 'Cabinet',
    pages: [
      { path: '', label: 'overview', group: null, permissions: [], icon: LayoutDashboardIcon },
      { path: '/bots', label: 'bots', group: null, permissions: [], icon: BotIcon }
    ]
  },
  [AREA_PATH.Admin]: { texts: 'Admin', pages: ADMIN_PAGES }
}

/** The frame of an area for a signed-in person: its sidebar, and in the header the menu of the person. */
export function AreaShell({
  area,
  account,
  permissions = [],
  adminOpens = false,
  botsLibrary = false,
  folded = [],
  children
}: {
  area: AreaPath
  account: MenuAccount & Pick<Account, 'timeZone'>
  /** What the admin holds: the admin area shows the pages of these only. */
  permissions?: readonly Permission[]
  /** Whether the admin area opens for the person: the menu of the cabinet leads there only then. */
  adminOpens?: boolean
  /** Whether the person may open the bots library (task 25.3): its link is in the header only then. */
  botsLibrary?: boolean
  /** The keys of the groups of the menu that the person left folded, from their cookie. */
  folded?: readonly string[]
  children: ReactNode
}): JSX.Element {
  const { texts, pages: all } = AREA_PAGES[area]
  const pages = all.filter((page) => isOpenTo(page, permissions))
  const t = useTranslations(texts)
  // The admin area always leads back to the cabinet; the cabinet leads to the admin area only a person it opens for
  const groupOf = (key: AdminGroup): NavigationGroup => {
    const parent = ADMIN_GROUP_PARENT[key]
    return { key, label: t(`groups.${key}`), parent: parent === undefined ? undefined : groupOf(parent) }
  }
  const otherArea = area === AREA_PATH.Admin ? AREA_PATH.Cabinet : adminOpens ? AREA_PATH.Admin : undefined
  return (
    <SidebarShell
      title={t('title')}
      folded={folded}
      items={pages.map(({ path, label, group, icon: Icon }) => ({
        href: `${area}${path}`,
        label: t(label),
        group: group === null ? undefined : groupOf(group),
        icon: <Icon aria-hidden="true" />
      }))}
      search={area === AREA_PATH.Admin && permissions.length === 0 ? undefined : <HeaderSearch area={area} />}
      libraryLink={botsLibrary ? <LibraryLink /> : undefined}
      userMenu={
        <>
          <NotificationBell timeZone={timeZoneName(account.timeZone)} />
          <UserMenu account={account} otherArea={otherArea} />
        </>
      }
    >
      {children}
    </SidebarShell>
  )
}
