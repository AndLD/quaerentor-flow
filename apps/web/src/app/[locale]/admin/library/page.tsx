import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LibraryPanel } from '@/components/admin/library-panel'
import { Link } from '@/i18n/navigation'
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

/** The line that leads to the starter sets of sources on the page Defaults (28.9), for who may change them. */
function StarterSetsLink(): JSX.Element {
  const t = useTranslations('Admin.libraryPage')
  return (
    <p className="text-sm">
      {t('starterBefore')}{' '}
      <Link href="/admin/defaults#starter-sets" className="font-medium underline underline-offset-4">
        {t('starterLink')}
      </Link>
      .
    </p>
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
      {access.permissions.includes(PERMISSION.DefaultsManage) && <StarterSetsLink />}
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
