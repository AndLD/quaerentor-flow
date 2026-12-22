import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

const VERIFY = 'https://ai.google.dev/gemini-api/docs/verification'
const REGIONS = 'https://ai.google.dev/gemini-api/docs/available-regions'

/** A user who cannot get a key of Gemini is not left at a closed door: each case that stops them, and what to do in it (task 21.6). */
export function NoKeyHelp(): JSX.Element {
  const t = useTranslations('Guide.real.key.noKey')
  const links = {
    verify: (chunks: React.ReactNode): JSX.Element => (
      <a href={VERIFY} target="_blank" rel="noreferrer" className="underline underline-offset-4">
        {chunks}
      </a>
    ),
    regions: (chunks: React.ReactNode): JSX.Element => (
      <a href={REGIONS} target="_blank" rel="noreferrer" className="underline underline-offset-4">
        {chunks}
      </a>
    )
  }
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <ul className="grid list-disc gap-2 pl-5 text-sm">
        <li>{t.rich('verify', links)}</li>
        <li>{t.rich('region', links)}</li>
        <li>{t('age')}</li>
        <li>{t('quota')}</li>
      </ul>
      <p className="text-sm">{t('none')}</p>
    </SettingsCard>
  )
}
