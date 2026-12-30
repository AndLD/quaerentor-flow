import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { OutsideSourcesPanel } from '@/components/admin/outside-sources/outside-sources-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readOutsideSources } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function OutsideSourcesTitle(): JSX.Element {
  const t = useTranslations('Admin.outsideSourcesPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The outside sources (task 28.5): each one's limit, its tries, its queue, its pause and what its requests came to, and the servers that fetch them. */
export default async function OutsideSourcesPage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/outside-sources'))
  const [sources, timeZone] = await Promise.all([readOutsideSources(), adminTimeZone(locale)])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <OutsideSourcesTitle />
      <OutsideSourcesPanel initial={sources} timeZone={timeZone} />
    </div>
  )
}
