import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { AuditPanel } from '@/components/admin/audit-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readAudit } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function AuditTitle(): JSX.Element {
  const t = useTranslations('Admin.auditPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The audit log of the admins' actions (task 13.8). */
export default async function AuditPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/audit'))
  const timeZone = await adminTimeZone(locale)
  const first = await readAudit()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <AuditTitle />
      <AuditPanel first={first} timeZone={timeZone} />
    </div>
  )
}
