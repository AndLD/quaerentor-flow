import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

const STEPS = ['create', 'admin', 'paste'] as const

/** The steps that make a Telegram bot and let it into a channel, and the word on its token: the card's body, and the guide in a window. */
export function ChannelStepsList(): JSX.Element {
  const t = useTranslations('Bots.channels.steps')
  return (
    <div className="grid gap-2">
      <ol className="grid list-decimal gap-2 pl-5 text-sm">
        {STEPS.map((step) => (
          <li key={step}>{t(step)}</li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">{t('secret')}</p>
    </div>
  )
}

/** How a Telegram bot is made and let into a channel, step by step. */
export function ChannelSteps(): JSX.Element {
  const t = useTranslations('Bots.channels.steps')
  return (
    <SettingsCard title={t('title')}>
      <ChannelStepsList />
    </SettingsCard>
  )
}
