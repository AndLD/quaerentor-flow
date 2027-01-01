import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PromoCodesPanel } from '@/components/admin/promo-codes-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readPromoCodes } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function PromoCodesTitle(): JSX.Element {
  const t = useTranslations('Admin.promoCodesPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The promo codes (task 17.5): the discounts and free months that a buyer enters before the checkout. */
export default async function PromoCodesPage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/promo-codes'))
  const timeZone = await adminTimeZone(locale)
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <PromoCodesTitle />
      <PromoCodesPanel initial={await readPromoCodes()} timeZone={timeZone} />
    </div>
  )
}
