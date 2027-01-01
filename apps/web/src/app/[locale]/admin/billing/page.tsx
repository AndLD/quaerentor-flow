import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BillingPanel } from '@/components/admin/billing-panel'
import { Link } from '@/i18n/navigation'
import { adminPageAt } from '@/lib/admin/pages'
import { readBilling, readBillingTotals } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page, and the way back to the user it is filtered to: an async page cannot use `useTranslations`. */
function BillingTitle({ user }: { user: string | null }): JSX.Element {
  const t = useTranslations('AdminBilling')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
      {user !== null && (
        <Link href={`/admin/users/${user}`} className="tap-line text-sm underline-offset-4 hover:underline">
          {t('backToUser')}
        </Link>
      )}
    </header>
  )
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The subscriptions and the payments, for the admins who help users (task 17.8): read only, with no card, and the totals of the live mode at the top. */
export default async function BillingPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ user?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const { user } = await searchParams
  const access = await requireAdminPage(locale, adminPageAt('/billing'))
  const timeZone = await adminTimeZone(locale)
  // A link from the page of a user names them by their id
  const of = user !== undefined && UUID.test(user) ? user : null
  const [first, totals] = await Promise.all([readBilling(of), readBillingTotals()])
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <BillingTitle user={of} />
      <BillingPanel
        first={first}
        totals={totals}
        user={of}
        timeZone={timeZone}
        canCompare={access.permissions.includes(PERMISSION.BuyingManage)}
      />
    </div>
  )
}
