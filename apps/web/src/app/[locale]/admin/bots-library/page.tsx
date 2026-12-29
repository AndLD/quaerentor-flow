import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { z } from 'zod'
import type { JSX } from 'react'
import { BotsLibraryPanel } from '@/components/admin/bots-library-panel'
import { ReviewSettingsCard } from '@/components/admin/bots-library-review-settings'
import { LandingListsCard } from '@/components/admin/landing-lists/landing-lists-card'
import { adminPageAt } from '@/lib/admin/pages'
import { readBotsLibrary, readLandingLists, readReviewSettings } from '@/lib/admin/read-admin'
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
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ search?: string | string[] }>
}): Promise<JSX.Element> {
  const { locale } = await params
  // A notice of a bot that was changed opens the list at that bot: its id is the search
  const { search } = await searchParams
  const found = typeof search === 'string' && z.uuid().safeParse(search).success ? search : undefined
  const access = await requireAdminPage(locale, adminPageAt('/bots-library'))
  const timeZone = await adminTimeZone(locale)
  const [first, review, landing] = await Promise.all([readBotsLibrary(found), readReviewSettings(), readLandingLists()])
  const manage = access.permissions.includes(PERMISSION.BotsLibraryManage)
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <BotsLibraryTitle />
      <ReviewSettingsCard settings={review} canManage={manage} />
      <LandingListsCard first={landing} canManage={manage} />
      <BotsLibraryPanel
        key={found ?? ''}
        first={first}
        timeZone={timeZone}
        rights={{ manage }}
        firstSearch={found ?? ''}
      />
    </div>
  )
}
