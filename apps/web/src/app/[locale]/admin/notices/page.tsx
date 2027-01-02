import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { NoticePanel } from '@/components/admin/notice-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readEmailSending, readNoticeAudience } from '@/lib/admin/read-admin'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function NoticesTitle(): JSX.Element {
  const t = useTranslations('Admin.noticesPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The notice to every user (task 15.6): written in both languages, previewed, and sent once it is confirmed. */
export default async function NoticesPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/notices'))
  const audience = await readNoticeAudience()
  const sending = await readEmailSending()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <NoticesTitle />
      <NoticePanel audience={audience} sending={sending} />
    </div>
  )
}
