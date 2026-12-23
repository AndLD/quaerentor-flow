import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { ContentPanel } from '@/components/admin/content-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readContent } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function ContentTitle(): JSX.Element {
  const t = useTranslations('Admin.contentPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The public content of the website (task 14.14): which pages and sections of it are visible to everyone, and the switch of each. */
export default async function ContentPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/content'))
  const timeZone = await adminTimeZone(locale)
  const entries = await readContent()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <ContentTitle />
      <ContentPanel
        entries={entries}
        timeZone={timeZone}
        rights={{
          visibility: access.permissions.includes(PERMISSION.ContentVisibility),
          preview: access.permissions.includes(PERMISSION.ContentPreview)
        }}
      />
    </div>
  )
}
