import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { DefaultsPanel } from '@/components/admin/defaults/defaults-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readServiceDefaults } from '@/lib/admin/read-admin'
import { Link } from '@/i18n/navigation'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function DefaultsTitle(): JSX.Element {
  const t = useTranslations('Admin.defaultsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
      <p className="text-sm">
        {t('reviewBefore')}{' '}
        <Link href="/admin/bots-library" className="font-medium underline underline-offset-4">
          {t('reviewLink')}
        </Link>
      </p>
    </header>
  )
}

/** The schedule a new bot starts with and the limits of the plans (task 13.14). */
export default async function DefaultsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/defaults'))
  const defaults = await readServiceDefaults()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <DefaultsTitle />
      <DefaultsPanel defaults={defaults} />
    </div>
  )
}
