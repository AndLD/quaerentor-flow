import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PendingDeletionsPanel } from '@/components/admin/pending-deletions-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readPendingDeletions } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function DeletionsTitle(): JSX.Element {
  const t = useTranslations('AdminDeletions')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The accounts that wait to be erased (task 13.11): each can be erased now or kept. */
export default async function DeletionsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/deletions'))
  const timeZone = await adminTimeZone(locale)
  const deletions = await readPendingDeletions()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <DeletionsTitle />
      <PendingDeletionsPanel first={deletions} timeZone={timeZone} />
    </div>
  )
}
