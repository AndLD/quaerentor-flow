import { type Bot, type Run, RUN_TRIGGER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotControls } from '@/components/bots/bot-controls'
import { BotTitle } from '@/components/bots/bot-title'
import { BotFacts } from '@/components/bots/bot-facts'
import { DraftCard } from '@/components/bots/draft/draft-card'
import { UnreadableBot } from '@/components/bots/unreadable-bot'
import { StepsLeftCard } from '@/components/guide/steps-left'
import { CopiedCard } from '@/components/bots/copied-card'
import { CopyCard } from '@/components/bots/copy-card'
import { DeleteCard } from '@/components/bots/delete-card'
import { WaitingCard } from '@/components/bots/runs/waiting-card'
import { SetupCard } from '@/components/bots/setup-card'
import { TestCard } from '@/components/bots/test/test-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { hasNoLiveDestination } from '@/lib/bots/channel-mode'
import { historyOpenToUsers } from '@/lib/bots/history-access'
import { nearestExample } from '@/lib/bots/nearest-example'
import { readBotOrUnreadable } from '@/lib/bots/read-bots'
import { UNREADABLE_BOT } from '@/lib/bots/unreadable'
import { readBotDraft } from '@/lib/bots/read-draft'
import { readRuns } from '@/lib/bots/read-runs'
import { hasOwnGeminiKey, readTestMode, readTestRefusal } from '@/lib/bots/read-test'
import { readGuideFacts } from '@/lib/guide/read-facts'
import { goalOfFacts } from '@/lib/guide/steps'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The way back to the list: an async page cannot use `useTranslations`. */
function BackToBots(): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <Link href="/app/bots" className="tap-line text-sm underline-offset-4 hover:underline">
      {t('back')}
    </Link>
  )
}

/** The title of the page, where the bot is renamed, with the way back. */
function BotHeader({ bot }: { bot: Bot }): JSX.Element {
  return (
    <header className="grid gap-2">
      <BackToBots />
      <BotTitle botId={bot.id} name={bot.name} />
    </header>
  )
}

export default async function BotPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  /** `copied` is set by the copy of a public bot, which leads here (task 25.6). */
  searchParams?: Promise<{ copied?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const copied = (await searchParams)?.copied
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [found, usage, draft] = await Promise.all([readBotOrUnreadable(botId), readLimits(), readBotDraft(botId)])
  if (found === null) notFound()
  if (found === UNREADABLE_BOT) return <UnreadableBot back={<BackToBots />} />
  const { bot, lastRun, runs } = found
  // The test mode is for a bot that cannot run at work yet: no channel of its own, or no key of its user's
  const offered = bot.configuration.destinations.length === 0 || !(await hasOwnGeminiKey(botId))
  const test = offered ? await Promise.all([readTestMode(), readRuns(botId), readTestRefusal(botId)]) : null
  // A bot on its way to real work says which steps are left; one with no channel and no digest is not on it yet
  const facts = await readGuideFacts(bot)
  const goal = goalOfFacts(facts)
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <BotHeader bot={bot} />
      {copied !== undefined && <CopiedCard botId={bot.id} facts={facts} />}
      <StateCard bot={bot} lastRun={lastRun} timeZone={timeZoneName(account.timeZone)} />
      {draft?.draft && <DraftCard botId={bot.id} />}
      <WaitingCard botId={bot.id} runs={runs} timeZone={timeZoneName(account.timeZone)} />
      {goal !== undefined && <StepsLeftCard botId={bot.id} goal={goal} facts={facts} />}
      {test !== null && (
        <TestCard
          botId={bot.id}
          mode={test[0]}
          example={nearestExample(bot.configuration)}
          lastRunId={test[1]?.find(({ trigger }) => trigger === RUN_TRIGGER.Test)?.id ?? null}
          timeZone={timeZoneName(account.timeZone)}
          refusal={test[2]}
        />
      )}
      <BotControls botId={bot.id} state={bot.state} />
      <SetupCard botId={bot.id} />
      <CopyCard botId={bot.id} name={bot.name} botLimit={usage.limits.bots} />
      <DeleteCard botId={bot.id} name={bot.name} />
    </div>
  )
}

function StateCard({ bot, lastRun, timeZone }: { bot: Bot; lastRun: Run | null; timeZone: string }): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <SettingsCard title={t('stateLabel')}>
      <BotFacts bot={bot} timeZone={timeZone} lastRun={lastRun} />
      {hasNoLiveDestination(bot.configuration) && (
        <p role="status" className="text-sm">
          {t('noLive')}{' '}
          <Link href={`/app/bots/${bot.id}/channels`} className="font-medium underline underline-offset-4">
            {t('toChannels')}
          </Link>
        </p>
      )}
      <Link href={`/app/bots/${bot.id}/runs`} className="tap-line w-fit font-medium underline underline-offset-4">
        {t('runs')}
      </Link>
      {historyOpenToUsers() && (
        <Link href={`/app/bots/${bot.id}/versions`} className="tap-line w-fit font-medium underline underline-offset-4">
          {t('versions')}
        </Link>
      )}
    </SettingsCard>
  )
}
