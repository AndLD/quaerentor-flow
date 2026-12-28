import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { z } from 'zod'
import { ReadersPanel } from '@/components/admin/readers/readers-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readReaderBots, readReaderLinks, readReaderSettings, readReaders } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function ReadersTitle(): JSX.Element {
  const t = useTranslations('Admin.readersPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The readers of a bot (task 27.3): the invitation links, the clean-up and the list; a user's page leads to the reader of their account. */
export default async function ReadersPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ account?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/readers'))
  const timeZone = await adminTimeZone(locale)
  const account = z.uuid().safeParse((await searchParams).account)
  const accountId = account.success ? account.data : undefined
  const manage = access.permissions.includes(PERMISSION.ReadersManage)
  // Whoever may change may read: a bot's page needs both
  const view = manage || access.permissions.includes(PERMISSION.ReadersView)
  // A page that may only change reads nothing of the list, and one that may only read has no bots to give
  const [first, links, settings, own] = await Promise.all([
    view ? readReaders(accountId) : Promise.resolve({ readers: [], next: null }),
    view ? readReaderLinks() : Promise.resolve([]),
    readReaderSettings().catch(() => ({ cleanup: { enabled: false, days: 30 } })),
    manage ? readReaderBots() : Promise.resolve(null)
  ])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <ReadersTitle />
      <ReadersPanel
        first={first}
        links={links}
        bots={own?.bots ?? []}
        adminLanguage={own?.language ?? 'en'}
        cleanup={settings.cleanup}
        rights={{ manage, users: access.permissions.includes(PERMISSION.UsersView) }}
        timeZone={timeZone}
        {...(accountId !== undefined && { accountId })}
      />
    </div>
  )
}
