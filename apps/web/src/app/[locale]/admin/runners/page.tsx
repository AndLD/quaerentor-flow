import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { RunnersPanel } from '@/components/admin/runners-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readRunners } from '@/lib/admin/read-admin'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function RunnersTitle(): JSX.Element {
  const t = useTranslations('Admin.runnersPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The runner groups: which runner takes which bots, their health, and the move of a bot to another group (task 13.12). */
export default async function RunnersPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/runners'))
  const runners = await readRunners()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <RunnersTitle />
      <RunnersPanel runners={runners} opensBots={access.permissions.includes(PERMISSION.BotsView)} />
    </div>
  )
}
