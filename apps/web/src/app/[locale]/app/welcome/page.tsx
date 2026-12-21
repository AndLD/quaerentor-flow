import type { Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { ChannelSteps } from '@/components/bots/channels/channel-steps'
import { Channels } from '@/components/bots/channels/channels'
import { PostForm } from '@/components/bots/post/post-form'
import { FirstBotStep } from '@/components/guide/first-bot-step'
import { OnboardingNav } from '@/components/guide/onboarding-nav'
import { ReadyStep } from '@/components/guide/ready-step'
import { KeyCard } from '@/components/keys/key-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { readBots, readBotSetup } from '@/lib/bots/read-bots'
import { hasOwnGeminiKey, readTestMode } from '@/lib/bots/read-test'
import { ONBOARDING_STEPS, onboardingPath, type OnboardingStep, onboardingStepOf } from '@/lib/guide/steps'
import { KEY_PROVIDERS } from '@/lib/keys/providers'
import { readKeys } from '@/lib/keys/read-keys'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The title and where the user is in the steps: an async page cannot use `useTranslations`. */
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

/** A step that works on the first bot, before there is one. */
function NoBot(): JSX.Element {
  const t = useTranslations('Guide.noBot')
  return (
    <SettingsCard title={t('title')}>
      <Link href={onboardingPath('bot')} className="w-fit font-medium underline underline-offset-4">
        {t('make')}
      </Link>
    </SettingsCard>
  )
}

/** The bot step once the first bot is there: it is the one the next steps set up. */
function MadeBot({ name }: { name: string }): JSX.Element {
  const t = useTranslations('Guide.made')
  return (
    <SettingsCard title={t('title')}>
      <p>{t('lead', { name })}</p>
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

/** The editors of the step: the same ones as on the pages of the cabinet. */
async function stepContent(step: OnboardingStep, bot: Bot | null, language: string): Promise<ReactNode> {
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
  if (step === 'bot') {
    if (bot !== null) return <MadeBot name={bot.name} />
    const [usage, mode, ownKey] = await Promise.all([readLimits(), readTestMode(), hasOwnGeminiKey()])
    return <FirstBotStep language={language} botLimit={usage.limits.bots} mode={mode} ownKey={ownKey} />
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

/** The onboarding (task 12.10): the keys, a first bot, its channel and the look of its post, one step a page. */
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

  const index = ONBOARDING_STEPS.indexOf(step)
  const at = (other: OnboardingStep | undefined): string | undefined =>
    other === undefined ? undefined : onboardingPath(other, bot?.id)
  const last = step === 'ready'
  // The bot's own step is left only with a bot: the steps after it set one up
  const next = step === 'bot' && bot === null ? undefined : ONBOARDING_STEPS[index + 1]

  return (
    <div className={`mx-auto grid gap-6 ${step === 'post' ? 'max-w-6xl' : 'max-w-2xl'}`}>
      <Progress step={step} />
      {await stepContent(step, bot, account.language)}
      <OnboardingNav
        key={step}
        back={at(ONBOARDING_STEPS[index - 1])}
        next={at(next)}
        finishTo={last ? (bot === null ? AREA_PATH.Cabinet : `${AREA_PATH.Cabinet}/bots/${bot.id}`) : undefined}
      />
    </div>
  )
}
