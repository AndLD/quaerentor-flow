import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotsPanel } from '@/components/admin/bots-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readBots } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function BotsTitle(): JSX.Element {
  const t = useTranslations('Admin.botsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The bots of every user (task 13.4): a search and the list, the newest first. */
export default async function BotsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/bots'))
  const timeZone = await adminTimeZone(locale)
  const first = await readBots()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <BotsTitle />
      <BotsPanel first={first} timeZone={timeZone} />
    </div>
  )
}
