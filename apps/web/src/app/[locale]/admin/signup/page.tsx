import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SignUpPanel } from '@/components/admin/signup-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readSignUp } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function SignUpTitle(): JSX.Element {
  const t = useTranslations('Admin.signupPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The sign-up (task 13.9): the switches, the waiting list, an approval past the cap and the removal of a person at their request. */
export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/signup'))
  const timeZone = await adminTimeZone(locale)
  const { settings, waiting, groups } = await readSignUp()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <SignUpTitle />
      <SignUpPanel
        settings={settings}
        waiting={waiting}
        groups={groups}
        timeZone={timeZone}
        rights={{
          manage: access.permissions.includes(PERMISSION.SignupManage),
          approve: access.permissions.includes(PERMISSION.WaitlistApprove)
        }}
      />
    </div>
  )
}
