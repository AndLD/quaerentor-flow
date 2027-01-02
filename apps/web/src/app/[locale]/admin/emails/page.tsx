import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { EmailCountPanel } from '@/components/admin/email-count-panel'
import { EmailLogPanel } from '@/components/admin/email-log-panel'
import { EmailSwitchesPanel } from '@/components/admin/email-switches-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readEmailCount, readEmailKinds, readEmails } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function EmailsTitle(): JSX.Element {
  const t = useTranslations('Admin.emailsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/**
 * The emails of the service: the count of the month and the log of what was sent, for `emails.view`, and the kinds with their switches, for
 * `emails.manage` (tasks 15.5, I-253).
 */
export default async function EmailsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/emails'))
  const timeZone = await adminTimeZone(locale)
  const canView = access.permissions.includes(PERMISSION.EmailsView)
  const canManage = access.permissions.includes(PERMISSION.EmailsManage)
  const [count, first, kinds] = await Promise.all([
    canView ? readEmailCount() : null,
    canView ? readEmails() : null,
    canManage ? readEmailKinds() : null
  ])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <EmailsTitle />
      {kinds !== null && <EmailSwitchesPanel initial={kinds} />}
      {count !== null && <EmailCountPanel count={count} />}
      {first !== null && <EmailLogPanel first={first} timeZone={timeZone} />}
    </div>
  )
}
