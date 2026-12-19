import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { AuthenticatorCard } from '@/components/security/authenticator-card'
import { EmailCard } from '@/components/security/email-card'
import { MethodsCard } from '@/components/security/methods-card'
import { PasswordCard } from '@/components/security/password-card'
import { PasswordlessCard } from '@/components/security/passwordless-card'
import { SessionsCard } from '@/components/security/sessions-card'
import { readSecurity } from '@/lib/security/read-security'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { linkNoticeOf } from '@/lib/session/notice'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`. */
function SecurityTitle(): JSX.Element {
  const t = useTranslations('Security')
  return <h1 className="text-2xl font-semibold">{t('title')}</h1>
}

export default async function SecurityPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ notice?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const { notice } = await searchParams
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const { ways, sessions } = await readSecurity()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <SecurityTitle />
      <MethodsCard
        password={ways.password}
        passwordAllowed={ways.passwordAllowed}
        google={ways.google}
        notice={linkNoticeOf(notice)}
      />
      {ways.password ? (
        <>
          <EmailCard email={account.email} />
          <PasswordCard />
        </>
      ) : (
        <PasswordlessCard email={account.email} />
      )}
      <AuthenticatorCard email={account.email} on={ways.authenticator} password={ways.password} />
      <SessionsCard sessions={sessions} timeZone={timeZoneName(account.timeZone)} />
    </div>
  )
}
