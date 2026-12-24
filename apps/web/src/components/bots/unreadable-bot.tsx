import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** The page of a bot whose stored settings this version cannot read (I-179): what it means for the bot, and that nothing is lost; `back` is the way back to the list. */
export function UnreadableBot({ back }: { back: ReactNode }): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <header className="grid gap-2">
        {back}
        <h1 className="text-2xl font-semibold">{t('unreadable.title')}</h1>
      </header>
      <SettingsCard title={t('unreadable.heading')}>
        <p role="status">{t('unreadable.what')}</p>
        <p>{t('unreadable.nothingLost')}</p>
      </SettingsCard>
    </div>
  )
}
