import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { RolesPanel } from '@/components/admin/roles-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readRoles } from '@/lib/admin/read-admin'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function RolesTitle(): JSX.Element {
  const t = useTranslations('Admin.rolesPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The roles of the admin area (record 0005): made, changed and deleted by who holds `roles.manage`, seen by who holds `admins.manage` too. */
export default async function RolesPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const { permissions } = await requireAdminPage(locale, adminPageAt('/roles'))
  const roles = await readRoles()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <RolesTitle />
      <RolesPanel roles={roles} held={permissions} canManage={permissions.includes(PERMISSION.RolesManage)} />
    </div>
  )
}
