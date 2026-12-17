import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { AdminsPanel } from '@/components/admin/admins-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readAdmins, readRoles } from '@/lib/admin/read-admin'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function AdminsTitle(): JSX.Element {
  const t = useTranslations('Admin.adminsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The admins (record 0005): the users who hold a role, found by email, given a role or several, and taken them. */
export default async function AdminsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/admins'))
  const [admins, roles] = await Promise.all([readAdmins(), readRoles()])
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <AdminsTitle />
      <AdminsPanel admins={admins} roles={roles} />
    </div>
  )
}
