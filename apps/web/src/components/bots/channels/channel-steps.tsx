import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

const STEPS = ['create', 'admin', 'paste'] as const

/** How a Telegram bot is made and let into a channel, step by step. */
export function ChannelSteps(): JSX.Element {
  const t = useTranslations('Bots.channels.steps')
  return (
    <SettingsCard title={t('title')}>
      <ol className="grid list-decimal gap-2 pl-5 text-sm">
        {STEPS.map((step) => (
          <li key={step}>{t(step)}</li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">{t('secret')}</p>
    </SettingsCard>
  )
}
