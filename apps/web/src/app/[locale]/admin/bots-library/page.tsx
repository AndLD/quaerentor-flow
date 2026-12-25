import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotsLibraryPanel } from '@/components/admin/bots-library-panel'
import { ReviewSettingsCard } from '@/components/admin/bots-library-review-settings'
import { adminPageAt } from '@/lib/admin/pages'
import { readBotsLibrary, readReviewSettings } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function BotsLibraryTitle(): JSX.Element {
  const t = useTranslations('Admin.botsLibraryPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The bots library (task 25.7), the public shelf of bots, not the library of sources: its figures, its bots, and the acts on them. */
export default async function BotsLibraryPage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/bots-library'))
  const timeZone = await adminTimeZone(locale)
  const [first, review] = await Promise.all([readBotsLibrary(), readReviewSettings()])
  const manage = access.permissions.includes(PERMISSION.BotsLibraryManage)
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <BotsLibraryTitle />
      <ReviewSettingsCard settings={review} canManage={manage} />
      <BotsLibraryPanel first={first} timeZone={timeZone} rights={{ manage }} />
    </div>
  )
}
