import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BillingCard } from '@/components/settings/billing-card'
import { DataCard } from '@/components/settings/data-card'
import { GuideCard } from '@/components/settings/guide-card'
import { NotificationsCard } from '@/components/settings/notifications-card'
import { PreferencesCard } from '@/components/settings/preferences-card'
import { ProfileCard } from '@/components/settings/profile-card'
import { TelegramCard } from '@/components/settings/telegram-card'
import { hasPassword } from '@/lib/security/read-security'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneChoices } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`, and the server API of next-intl runs in the server build only. */
function SettingsTitle(): JSX.Element {
  const t = useTranslations('Settings')
  return <h1 className="text-2xl font-semibold">{t('title')}</h1>
}

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const password = await hasPassword()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <SettingsTitle />
      <ProfileCard name={account.name} email={account.email} avatarUrl={account.avatarUrl} />
      <PreferencesCard
        language={account.language}
        timeZone={account.timeZone}
        timeZones={timeZoneChoices(Intl.supportedValuesOf('timeZone'), account.timeZone)}
      />
      <BillingCard />
      <NotificationsCard />
      <TelegramCard />
      <GuideCard />
      <DataCard password={password} />
    </div>
  )
}
