import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { DefaultsPanel } from '@/components/admin/defaults/defaults-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readLimitPresets, readServiceDefaults, readServiceResources, readStarterSets } from '@/lib/admin/read-admin'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function DefaultsTitle(): JSX.Element {
  const t = useTranslations('Admin.defaultsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/**
 * What a new bot starts with, the limits of the plans, the presets of limits and the limits of the free tests (tasks 13.14, 13.19 and 21.7,
 * I-241). The page opens for `defaults.manage` or `users.limits` and reads, and shows, only what the admin may change: the presets are for
 * `users.limits`, the rest for `defaults.manage`. The limits of the test mode are read by the dashboard's route, so they need `dashboard.view` too.
 */
export default async function DefaultsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const { permissions } = await requireAdminPage(locale, adminPageAt('/defaults'))
  const manages = permissions.includes(PERMISSION.DefaultsManage)
  const [defaults, starterSets, presets, resources] = await Promise.all([
    manages ? readServiceDefaults() : null,
    manages ? readStarterSets() : null,
    permissions.includes(PERMISSION.UsersLimits) ? readLimitPresets() : null,
    manages && permissions.includes(PERMISSION.DashboardView) ? readServiceResources() : null
  ])
  return (
    <div className="mx-auto grid max-w-3xl gap-8">
      <DefaultsTitle />
      <DefaultsPanel
        parts={{ defaults, starterSets, presets, testLimits: resources?.limits ?? null }}
        holds={permissions}
      />
    </div>
  )
}
