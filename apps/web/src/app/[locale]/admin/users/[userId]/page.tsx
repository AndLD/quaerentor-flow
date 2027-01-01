import { PERMISSION } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { UserPanel } from '@/components/admin/user-panel'
import { Link } from '@/i18n/navigation'
import { adminPageAt } from '@/lib/admin/pages'
import { readAdminPlans, readSharedBots, readUser } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The way back to the list: an async page cannot use `useTranslations`. */
function BackToUsers(): JSX.Element {
  const t = useTranslations('AdminUsers')
  return (
    <Link href="/admin/users" className="tap-line text-sm underline-offset-4 hover:underline">
      {t('back')}
    </Link>
  )
}

/** The way to the readers' page, filtered to this account: the person is a reader when their chat is joined to the service's bot (task 27.3). */
function ToTheirReader({ userId }: { userId: string }): JSX.Element {
  const t = useTranslations('AdminUsers')
  return (
    <Link href={`/admin/readers?account=${userId}`} className="tap-line text-sm underline-offset-4 hover:underline">
      {t('readerLink')}
    </Link>
  )
}

/** The way to the billing page, filtered to this user's subscriptions and payments (task 17.8). */
function ToTheirBilling({ userId }: { userId: string }): JSX.Element {
  const t = useTranslations('AdminUsers')
  return (
    <Link href={`/admin/billing?user=${userId}`} className="tap-line text-sm underline-offset-4 hover:underline">
      {t('billingLink')}
    </Link>
  )
}

/** A user's page (task 13.3): their bots and usage, the block, and the limits an admin raised for them. */
export default async function UserPage({
  params
}: {
  params: Promise<{ locale: string; userId: string }>
}): Promise<JSX.Element> {
  const { locale, userId } = await params
  const access = await requireAdminPage(locale, adminPageAt('/users'))
  const timeZone = await adminTimeZone(locale)
  const mayGivePlan = access.permissions.includes(PERMISSION.PlansManage)
  const [detail, shared, plans] = await Promise.all([
    readUser(userId),
    readSharedBots(userId),
    mayGivePlan ? readAdminPlans() : Promise.resolve(null)
  ])
  if (detail === null) notFound()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <BackToUsers />
      <UserPanel
        detail={detail}
        sharedBots={shared ?? []}
        catalog={plans?.plans.map(({ id, name }) => ({ id, name })) ?? []}
        timeZone={timeZone}
        rights={{
          manage: access.permissions.includes(PERMISSION.UsersManage),
          limits: access.permissions.includes(PERMISSION.UsersLimits),
          security: access.permissions.includes(PERMISSION.UsersSecurity),
          library: access.permissions.includes(PERMISSION.BotsLibraryManage),
          botsManage: access.permissions.includes(PERMISSION.BotsManage),
          plans: mayGivePlan,
          libraryView:
            access.permissions.includes(PERMISSION.BotsLibraryView) ||
            access.permissions.includes(PERMISSION.BotsLibraryManage)
        }}
      />
      {access.permissions.includes(PERMISSION.ReadersView) && <ToTheirReader userId={userId} />}
      {access.permissions.includes(PERMISSION.BillingView) && <ToTheirBilling userId={userId} />}
    </div>
  )
}
