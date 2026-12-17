import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { AreaShell } from '@/components/shell/area-shell'
import { Notice } from '@/components/shell/notice'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAdmin } from '@/lib/session/guards'

/** What an admin whose session did not pass the second factor sees instead of the area (record 0005); its reasons are told on `/admin` itself. */
function Closed(): JSX.Element {
  const t = useTranslations('Admin.closed')
  return <Notice title={t('title')} text={t('text')} />
}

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
  return (
    <AreaShell area={AREA_PATH.Admin} email={account.email} permissions={access.secondFactor ? access.permissions : []}>
      {access.secondFactor ? children : <Closed />}
    </AreaShell>
  )
}
