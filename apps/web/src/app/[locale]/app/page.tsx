import { useTranslations } from 'next-intl'
import { redirect } from 'next/navigation'
import type { JSX } from 'react'
import { KeysCard } from '@/components/cabinet/keys-card'
import { LimitsCard } from '@/components/cabinet/limits-card'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH, WELCOME_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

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

export default async function CabinetPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  // A first visit is guided: until the user finishes or skips the onboarding, the home page leads to it
  if (!account.onboardingDone) redirect(`/${locale}${WELCOME_PATH}`)
  const usage = await readLimits()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <CabinetTitle />
      <LimitsCard usage={usage} />
      <KeysCard />
    </div>
  )
}
