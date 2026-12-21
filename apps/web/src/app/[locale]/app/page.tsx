import { useTranslations } from 'next-intl'
import { RUN_STATE } from '@quaerentor/contracts'
import { redirect } from 'next/navigation'
import type { JSX } from 'react'
import { KeysCard } from '@/components/cabinet/keys-card'
import { LimitsCard } from '@/components/cabinet/limits-card'
import { EndSetup } from '@/components/guide/end-setup'
import { readBots } from '@/lib/bots/read-bots'
import { readRuns } from '@/lib/bots/read-runs'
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

/** The states of a run that showed its user a post, or what it would have published. */
const RUN_SHOWN: readonly string[] = [RUN_STATE.Previewed, RUN_STATE.Published, RUN_STATE.NotDelivered]

/** Whether a bot of the visitor has run, so that they are not asked to set one up again (task 21.5). */
async function hasRun(): Promise<boolean> {
  const bots = await readBots()
  const runs = await Promise.all(bots.map(({ id }) => readRuns(id)))
  return runs.some((each) => each?.some(({ state }) => RUN_SHOWN.includes(state)) === true)
}

export default async function CabinetPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  // A first visit is guided: until the user skips the first setup, goes on from it or has a bot that ran, the home page leads to it
  const ran = !account.onboardingDone && (await hasRun())
  if (!account.onboardingDone && !ran) redirect(`/${locale}${WELCOME_PATH}`)
  const usage = await readLimits()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      {ran && <EndSetup />}
      <CabinetTitle />
      <LimitsCard usage={usage} />
      <KeysCard />
    </div>
  )
}
