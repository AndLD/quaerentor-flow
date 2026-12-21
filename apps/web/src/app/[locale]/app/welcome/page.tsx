import { type Bot, RUN_TRIGGER, SETUP_STEP } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { ChannelSteps } from '@/components/bots/channels/channel-steps'
import { Channels } from '@/components/bots/channels/channels'
import { PostForm } from '@/components/bots/post/post-form'
import { FirstBotStep } from '@/components/guide/first-bot-step'
import { OnboardingNav } from '@/components/guide/onboarding-nav'
import { ReadyStep } from '@/components/guide/ready-step'
import { SetupMarks } from '@/components/guide/setup-mark'
import { TestCard } from '@/components/bots/test/test-card'
import { KeyCard } from '@/components/keys/key-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { nearestExample } from '@/lib/bots/nearest-example'
import { readBots, readBotSetup } from '@/lib/bots/read-bots'
import { readRuns } from '@/lib/bots/read-runs'
import { hasOwnGeminiKey, readTestMode, readTestRefusal } from '@/lib/bots/read-test'
import { ONBOARDING_STEPS, onboardingPath, type OnboardingStep, onboardingStepOf } from '@/lib/guide/steps'
import { KEY_PROVIDERS } from '@/lib/keys/providers'
import { readKeys } from '@/lib/keys/read-keys'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH, WELCOME_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the steps to real work and where the user is in them: an async page cannot use `useTranslations`. */
function Progress({ step }: { step: OnboardingStep }): JSX.Element {
  const t = useTranslations('Guide')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
      <ol aria-label={t('stepsLabel')} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {ONBOARDING_STEPS.map((each, index) => (
          <li
            key={each}
            aria-current={each === step ? 'step' : undefined}
            className={each === step ? 'font-semibold' : 'text-muted-foreground'}
          >
            {index + 1}. {t(`steps.${each}`)}
          </li>
        ))}
      </ol>
    </header>
  )
}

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
      <Link href={WELCOME_PATH} className="w-fit font-medium underline underline-offset-4">
        {t('make')}
      </Link>
    </SettingsCard>
  )
}

/** The post step before the bot has a channel, whose template it would edit. */
function NoChannel({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Guide.noChannel')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <Link href={onboardingPath('channel', botId)} className="w-fit font-medium underline underline-offset-4">
        {t('add')}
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
    const [usage, mode, ownKey] = await Promise.all([readLimits(), readTestMode(), hasOwnGeminiKey()])
    return <FirstBotStep language={language} botLimit={usage.limits.bots} mode={mode} ownKey={ownKey} />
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

/** The editors of the steps to real work: the same ones as on the pages of the cabinet. */
async function stepContent(step: OnboardingStep, bot: Bot | null): Promise<ReactNode> {
  if (step === 'keys') {
    const keys = await readKeys()
    return KEY_PROVIDERS.map((provider) => (
      <KeyCard
        key={provider.provider}
        {...provider}
        status={keys.find((status) => status.provider === provider.provider) ?? null}
      />
    ))
  }
  if (bot === null) return <NoBot />
  if (step === 'channel') {
    return (
      <>
        <ChannelSteps />
        <Channels key={bot.id} bot={bot} />
      </>
    )
  }
  if (step === 'post') {
    return bot.configuration.destinations.length === 0 ? (
      <NoChannel botId={bot.id} />
    ) : (
      <PostForm key={bot.id} bot={bot} />
    )
  }
  return <ReadyStep bot={bot} keys={await readKeys()} />
}

/**
 * The first setup (task 21.5) and, with `?step=`, the steps to real work (12.10, until the guide of 21.6). Where the user stopped is read
 * from what they made, so they go on there on any device.
 */
export default async function WelcomePage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ step?: string; bot?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const query = await searchParams
  const step = onboardingStepOf(query.step)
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

  const index = ONBOARDING_STEPS.indexOf(step)
  const at = (other: OnboardingStep | undefined): string | undefined =>
    other === undefined ? undefined : onboardingPath(other, bot?.id)
  const last = step === 'ready'

  return (
    <div className={`mx-auto grid gap-6 ${step === 'post' ? 'max-w-6xl' : 'max-w-2xl'}`}>
      <Progress step={step} />
      {await stepContent(step, bot)}
      <OnboardingNav
        key={step}
        back={index === 0 ? undefined : at(ONBOARDING_STEPS[index - 1])}
        next={at(ONBOARDING_STEPS[index + 1])}
        finishTo={last ? (bot === null ? AREA_PATH.Cabinet : `${AREA_PATH.Cabinet}/bots/${bot.id}`) : undefined}
      />
    </div>
  )
}
