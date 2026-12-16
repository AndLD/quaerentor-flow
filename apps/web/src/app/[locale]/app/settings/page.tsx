import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { DataCard } from '@/components/settings/data-card'
import { EmailCard } from '@/components/settings/email-card'
import { GuideCard } from '@/components/settings/guide-card'
import { PasswordCard } from '@/components/settings/password-card'
import { PasswordlessCard } from '@/components/settings/passwordless-card'
import { PreferencesCard } from '@/components/settings/preferences-card'
import { ProfileCard } from '@/components/settings/profile-card'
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
      {password ? (
        <>
          <EmailCard email={account.email} />
          <PasswordCard />
        </>
      ) : (
        <PasswordlessCard email={account.email} />
      )}
      <PreferencesCard
        language={account.language}
        timeZone={account.timeZone}
        timeZones={timeZoneChoices(Intl.supportedValuesOf('timeZone'), account.timeZone)}
      />
      <GuideCard />
      <DataCard password={password} />
    </div>
  )
}
