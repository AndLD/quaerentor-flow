import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { UsersPanel } from '@/components/admin/users-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readUsers, readUserTags } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function UsersTitle(): JSX.Element {
  const t = useTranslations('Admin.usersPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The users of the service (task 13.3): a search and the list, the newest first. */
export default async function UsersPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/users'))
  const timeZone = await adminTimeZone(locale)
  const [first, tags] = await Promise.all([readUsers(), readUserTags()])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <UsersTitle />
      <UsersPanel
        first={first}
        timeZone={timeZone}
        tags={tags}
        canManageTags={access.permissions.includes(PERMISSION.UsersManage)}
      />
    </div>
  )
}
