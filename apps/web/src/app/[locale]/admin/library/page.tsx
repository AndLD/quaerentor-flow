import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LibraryPanel } from '@/components/admin/library-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readLibrary } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function LibraryTitle(): JSX.Element {
  const t = useTranslations('Admin.libraryPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The library of sources (task 13.13): the sources, the feeds and the outlets, with those that wait for approval and the feeds that stopped answering. */
export default async function LibraryPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/library'))
  const timeZone = await adminTimeZone(locale)
  const first = await readLibrary()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <LibraryTitle />
      <LibraryPanel
        first={first}
        timeZone={timeZone}
        rights={{
          review: access.permissions.includes(PERMISSION.LibraryReview),
          manage: access.permissions.includes(PERMISSION.LibraryManage)
        }}
      />
    </div>
  )
}
