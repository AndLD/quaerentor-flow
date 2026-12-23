import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { QueuesPanel } from '@/components/admin/queues-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readQueues } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function QueuesTitle(): JSX.Element {
  const t = useTranslations('Admin.queuesPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The queues of the service and their failed jobs, to retry or drop (task 13.12). */
export default async function QueuesPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/queues'))
  const [timeZone, queues] = await Promise.all([adminTimeZone(locale), readQueues()])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <QueuesTitle />
      <QueuesPanel queues={queues} timeZone={timeZone} />
    </div>
  )
}
