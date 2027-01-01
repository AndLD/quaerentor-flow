import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BuyingPanel } from '@/components/admin/buying-panel'
import { TrialPanel } from '@/components/admin/trial-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readBuying, readTrialSetting } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function BuyingTitle(): JSX.Element {
  const t = useTranslations('Admin.buyingPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The switch of buying (task 17.3): closed, open for the people with a chosen tag, or open to everyone; and the length of the trial (task 17.4). */
export default async function BuyingPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/buying'))
  const timeZone = await adminTimeZone(locale)
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <BuyingTitle />
      <BuyingPanel initial={await readBuying()} timeZone={timeZone} />
      <TrialPanel initial={await readTrialSetting()} timeZone={timeZone} />
    </div>
  )
}
