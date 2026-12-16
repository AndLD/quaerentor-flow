import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { KeysCard } from '@/components/cabinet/keys-card'
import { LimitsCard } from '@/components/cabinet/limits-card'
import { readLimits } from '@/lib/limits/read-limits'

/** The title and the first words of the page: an async page cannot use `useTranslations`. */
function CabinetTitle(): JSX.Element {
  const t = useTranslations('Cabinet')
  return (
    <>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('empty')}</p>
    </>
  )
}

export default async function CabinetPage(): Promise<JSX.Element> {
  const usage = await readLimits()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <CabinetTitle />
      <LimitsCard usage={usage} />
      <KeysCard />
    </div>
  )
}
