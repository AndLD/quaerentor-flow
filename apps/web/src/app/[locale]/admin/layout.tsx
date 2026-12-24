import { CONTENT_KEY } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import type { JSX, ReactNode } from 'react'
import { ClosedNotice } from '@/components/admin/closed-notice'
import { AreaShell } from '@/components/shell/area-shell'
import { ADMIN_MENU_COOKIE, parseFolds } from '@/lib/admin/menu-folds'
import { AREA_PATH } from '@/lib/session/areas'
import { readWays } from '@/lib/security/read-security'
import { requireAdmin } from '@/lib/session/guards'
import { readContentAccessOf } from '@/lib/site/content'

/** The admin area: a visitor with no role does not find it, and one whose session did not pass the second factor finds it closed. */
export default async function AdminLayout({
  children,
  params
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const { account, access } = await requireAdmin(locale)
  const folded = parseFolds((await cookies()).get(ADMIN_MENU_COOKIE)?.value)
  const ways = access.secondFactor ? null : await readWays()
  const botsLibrary = (await readContentAccessOf(CONTENT_KEY.BotsLibrary)) !== null
  return (
    <AreaShell
      area={AREA_PATH.Admin}
      account={account}
      permissions={access.secondFactor ? access.permissions : []}
      folded={folded}
      botsLibrary={botsLibrary}
    >
      {ways === null ? children : <ClosedNotice ways={ways} />}
    </AreaShell>
  )
}
