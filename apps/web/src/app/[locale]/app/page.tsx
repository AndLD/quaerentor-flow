import { useTranslations } from 'next-intl'
import { type BotList, type Run, RUN_STATE } from '@quaerentor/contracts'
import { redirect } from 'next/navigation'
import type { JSX } from 'react'
import { BotsCard } from '@/components/cabinet/bots-card'
import { KeysCard } from '@/components/cabinet/keys-card'
import { LimitsCard } from '@/components/cabinet/limits-card'
import { SharedWithMe } from '@/components/bots/sharing/shared-with-me'
import { EndSetup } from '@/components/guide/end-setup'
import { readBots } from '@/lib/bots/read-bots'
import { readRuns } from '@/lib/bots/read-runs'
import { readMyInvitations, readSharing } from '@/lib/bots/read-standing'
import { readOnServiceKeys } from '@/lib/keys/read-keys'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH, WELCOME_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`. */
function CabinetTitle(): JSX.Element {
  const t = useTranslations('Cabinet')
  return <h1 className="text-2xl font-semibold">{t('title')}</h1>
}

/** How many of the newest bots the page lists; the page of the bots lists them all. */
const LISTED_BOTS = 3

/** The states of a run that showed its user a post, or what it would have published. */
const RUN_SHOWN: readonly string[] = [RUN_STATE.Previewed, RUN_STATE.Published, RUN_STATE.NotDelivered]

/** The newest run of each bot whose settings can be read (a bot that cannot be read keeps no run to tell); a bot that is gone has none. */
async function readLastRuns(bots: BotList['bots']): Promise<Map<string, Run[]>> {
  const readable = bots.filter(({ unreadable }) => unreadable !== true)
  const runs = await Promise.all(readable.map(({ id }) => readRuns(id)))
  return new Map(readable.map(({ id }, index) => [id, runs[index] ?? []]))
}

/** Whether a bot of the visitor has run, so that they are not asked to set one up again (task 21.5). */
function hasRun(runs: ReadonlyMap<string, Run[]>): boolean {
  return [...runs.values()].some((each) => each.some(({ state }) => RUN_SHOWN.includes(state)))
}

export default async function CabinetPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const bots = await readBots()
  // The list has the oldest bot first: the newest are at its end
  const newest = bots.slice(-LISTED_BOTS).reverse()
  const firstSetup = !account.onboardingDone
  const runs = await readLastRuns(firstSetup ? bots : newest)
  // A first visit is guided: until the user skips the first setup, goes on from it or has a bot that ran, the home page leads to it
  const ran = firstSetup && hasRun(runs)
  if (firstSetup && !ran) redirect(`/${locale}${WELCOME_PATH}`)
  const [usage, onServiceKeys, sharing, invitations] = await Promise.all([
    readLimits(),
    readOnServiceKeys(),
    readSharing(),
    readMyInvitations()
  ])
  const lastRuns = new Map(
    newest.filter(({ unreadable }) => unreadable !== true).map(({ id }) => [id, runs.get(id)?.[0] ?? null] as const)
  )
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      {ran && <EndSetup />}
      <CabinetTitle />
      <SharedWithMe invitations={invitations} bots={sharing.shared} timeZone={timeZoneName(account.timeZone)} />
      <BotsCard bots={newest} total={bots.length} lastRuns={lastRuns} timeZone={timeZoneName(account.timeZone)} />
      <LimitsCard usage={usage} />
      <KeysCard onServiceKeys={onServiceKeys} />
    </div>
  )
}
