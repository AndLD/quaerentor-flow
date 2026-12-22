import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { EmailLogPanel } from '@/components/admin/email-log-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readEmails } from '@/lib/admin/read-admin'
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

/** The emails the service sent, with their bounces and complaints (task 15.5). */
export default async function EmailsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/emails'))
  const timeZone = await adminTimeZone(locale)
  const first = await readEmails()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <EmailsTitle />
      <EmailLogPanel first={first} timeZone={timeZone} />
    </div>
  )
}
