import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { OutletsPanel } from '@/components/admin/outlets-panel'
import { OutletsTakeCard } from '@/components/admin/outlets-take-card'
import { adminPageAt } from '@/lib/admin/pages'
import { readOutlets, readOutletSettings } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function SearchTitle(): JSX.Element {
  const t = useTranslations('Admin.searchPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The search (task 13.6): the outlets of the library with their feeds, switched, searched, chosen and taken away. */
export default async function SearchPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/search'))
  const timeZone = await adminTimeZone(locale)
  const [first, settings] = await Promise.all([readOutlets(), readOutletSettings()])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <SearchTitle />
      <OutletsTakeCard settings={settings} canManage={access.permissions.includes(PERMISSION.OutletsManage)} />
      <OutletsPanel
        first={first}
        timeZone={timeZone}
        rights={{
          outlets: access.permissions.includes(PERMISSION.OutletsManage),
          library: access.permissions.includes(PERMISSION.LibraryManage)
        }}
      />
    </div>
  )
}
