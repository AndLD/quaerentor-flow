import { type Bot, RUN_TRIGGER, SETUP_STEP } from '@quaerentor/contracts'
import { redirect } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { ChannelSteps } from '@/components/bots/channels/channel-steps'
import { Channels } from '@/components/bots/channels/channels'
import { PostForm } from '@/components/bots/post/post-form'
import { FirstBotStep } from '@/components/guide/first-bot-step'
import { OnboardingNav } from '@/components/guide/onboarding-nav'
import { DigestStep } from '@/components/guide/digest-step'
import { GuideProgress } from '@/components/guide/guide-progress'
import { NoKeyHelp } from '@/components/guide/no-key-help'
import { SendTestPost } from '@/components/guide/send-test-post'
import { StepHelp } from '@/components/guide/step-help'
import { SwitchOn } from '@/components/guide/switch-on'
import { WhereStep } from '@/components/guide/where-step'
import { ScheduleForm } from '@/components/bots/schedule/schedule-form'
import { SetupMarks } from '@/components/guide/setup-mark'
import { TestCard } from '@/components/bots/test/test-card'
import { KeyCard } from '@/components/keys/key-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { nearestExample } from '@/lib/bots/nearest-example'
import { readBots, readBotSetup } from '@/lib/bots/read-bots'
import { readRuns } from '@/lib/bots/read-runs'
import { hasOwnGeminiKey, readIdeaAllowance, readTestMode, readTestRefusal } from '@/lib/bots/read-test'
import { channelsOf } from '@/lib/bots/digest'
import { readGuideFacts } from '@/lib/guide/read-facts'
import {
  type GuideFacts,
  type GuideGoal,
  goalOf,
  goalOfFacts,
  guidePath,
  guideStepOf,
  stepsOf,
  WHERE_STEP
} from '@/lib/guide/steps'
import { KEY_PROVIDERS } from '@/lib/keys/providers'
import { readKeyList } from '@/lib/keys/read-keys'
import { ServiceKeysNotice } from '@/components/keys/service-keys-notice'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH, WELCOME_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneChoices, timeZoneName } from '@/lib/settings/time-zones'

/** The title of the first setup: the bot, then its test run. */
function SetupTitle(): JSX.Element {
  const t = useTranslations('Setup')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** A step that works on a bot, before there is one: the first setup makes it. */
function NoBot(): JSX.Element {
  const t = useTranslations('Guide.noBot')
  return (
    <SettingsCard title={t('title')}>
      <Link href={WELCOME_PATH} className="tap-line w-fit font-medium underline underline-offset-4">
        {t('make')}
      </Link>
    </SettingsCard>
  )
}

/** The bot the first setup goes on with, and the way to make another. */
function MadeBot({ name }: { name: string }): JSX.Element {
  const t = useTranslations('Setup.made')
  return (
    <SettingsCard title={t('title')}>
      <p data-selectable>{t('lead', { name })}</p>
    </SettingsCard>
  )
}

/**
 * The first setup (task 21.5): a bot from a sentence or an example, then its test run, offered where the user left the setup, on another
 * device too.
 */
async function setupContent(bot: Bot | null, language: string, timeZone: string): Promise<ReactNode> {
  if (bot === null) {
    const [usage, mode, ownKey, allowance] = await Promise.all([
      readLimits(),
      readTestMode(),
      hasOwnGeminiKey(),
      readIdeaAllowance()
    ])
    return (
      <FirstBotStep
        language={language}
        timeZone={timeZone}
        botLimit={usage.limits.bots}
        botsUsed={usage.botsUsed}
        allowance={allowance}
        sentenceLimit={usage.limits.sentenceLength}
        mode={mode}
        ownKey={ownKey}
      />
    )
  }
  const [mode, runs, refusal] = await Promise.all([readTestMode(), readRuns(bot.id), readTestRefusal(bot.id)])
  return (
    <>
      <MadeBot name={bot.name} />
      <TestCard
        botId={bot.id}
        mode={mode}
        example={nearestExample(bot.configuration)}
        lastRunId={runs?.find(({ trigger }) => trigger === RUN_TRIGGER.Test)?.id ?? null}
        timeZone={timeZone}
        refusal={refusal}
      />
    </>
  )
}

/** The title of the guide to real work, with its question or its steps, and where the user is in them. */
function GuideTitle({
  goal,
  step,
  facts,
  botId
}: {
  goal?: GuideGoal
  step: string
  facts?: GuideFacts
  botId?: string
}): JSX.Element {
  const t = useTranslations('Guide.real')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
      {goal !== undefined && facts !== undefined && botId !== undefined && (
        <GuideProgress goal={goal} step={step} facts={facts} botId={botId} />
      )}
    </header>
  )
}

/** The editor or the action of a step: the same ones as on the pages of the cabinet. */
async function stepContent(step: string, bot: Bot, account: { timeZone: string }): Promise<ReactNode> {
  if (step === 'key') {
    const { keys, serviceKeys } = await readKeyList()
    // Their bots work on the service's keys: the step asks for none (task 13.21)
    if (serviceKeys) return <ServiceKeysNotice />
    return (
      <>
        {KEY_PROVIDERS.map((provider) => (
          <KeyCard
            key={provider.provider}
            {...provider}
            status={keys.find((status) => status.provider === provider.provider) ?? null}
          />
        ))}
        <NoKeyHelp />
      </>
    )
  }
  if (step === 'digest') return <DigestStep key={bot.id} bot={bot} />
  if (step === 'telegram-bot' || step === 'channel') {
    return (
      <>
        <ChannelSteps />
        <Channels key={bot.id} bot={bot} />
      </>
    )
  }
  if (step === 'post') {
    return channelsOf(bot.configuration.destinations).length > 0 ? (
      <>
        <PostForm key={bot.id} bot={bot} timeZone={account.timeZone} />
        <SendTestPost bot={bot} />
      </>
    ) : (
      <SendTestPost bot={bot} />
    )
  }
  const { limits } = await readLimits()
  return (
    <>
      <ScheduleForm
        bot={bot}
        timeZones={timeZoneChoices(Intl.supportedValuesOf('timeZone'), bot.configuration.timeZone)}
        runLimit={limits.runsPer24Hours}
        dayLimit={limits.retentionDays}
      />
      <SwitchOn bot={bot} timeZone={timeZoneName(account.timeZone)} />
    </>
  )
}

/**
 * The first setup (task 21.5) and, with `?step=`, the guide to real work (task 21.6): where the posts go, then the steps of that way, each done
 * when the service has checked it. Where the user stopped is read from what they made, so they go on there on any device.
 */
export default async function WelcomePage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ step?: string; bot?: string; goal?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const query = await searchParams
  const step = guideStepOf(query.step)
  const bots = await readBots()
  const chosen = bots.find(({ id }) => id === query.bot) ?? bots[0]
  const bot = chosen === undefined ? null : await readBotSetup(chosen.id)

  if (step === undefined) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6">
        <SetupTitle />
        <SetupMarks steps={[SETUP_STEP.Opened]} />
        {await setupContent(bot, account.language, timeZoneName(account.timeZone))}
        <OnboardingNav key="setup" />
      </div>
    )
  }
  if (bot === null)
    return (
      <div className="mx-auto grid max-w-2xl gap-6">
        <GuideTitle step={step} />
        <NoBot />
        <OnboardingNav key={step} />
      </div>
    )

  const facts = await readGuideFacts(bot)
  const goal = goalOf(query.goal) ?? goalOfFacts(facts)
  if (step === WHERE_STEP || goal === undefined) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6">
        <GuideTitle step={WHERE_STEP} />
        <WhereStep botId={bot.id} />
        <OnboardingNav key={WHERE_STEP} next={guidePath('key', bot.id, goal)} />
      </div>
    )
  }
  const steps = stepsOf(goal)
  const index = steps.findIndex(({ id }) => id === step)
  // A step of the other goal leads to the first of this one
  if (index === -1) redirect(`/${locale}${guidePath(steps[0]?.id ?? WHERE_STEP, bot.id, goal)}`)
  const current = steps[index]
  const at = (other: string | undefined): string | undefined =>
    other === undefined ? undefined : guidePath(other, bot.id, goal)
  const last = index === steps.length - 1
  const reached = steps.filter(({ done }) => done(facts)).flatMap(({ marks }) => (marks === undefined ? [] : [marks]))
  return (
    <div className={`mx-auto grid gap-6 ${step === 'post' ? 'max-w-6xl' : 'max-w-2xl'}`}>
      <GuideTitle goal={goal} step={step} facts={facts} botId={bot.id} />
      <SetupMarks steps={[SETUP_STEP.RealWorkChosen, ...reached]} />
      {current !== undefined && <StepHelp step={current} />}
      {await stepContent(step, bot, account)}
      <OnboardingNav
        key={step}
        back={index === 0 ? at(WHERE_STEP) : at(steps[index - 1]?.id)}
        next={at(steps[index + 1]?.id)}
        finishTo={last && current?.done(facts) === true ? `${AREA_PATH.Cabinet}/bots/${bot.id}` : undefined}
      />
    </div>
  )
}
