import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { KEY_PROVIDERS } from '@/lib/keys/providers'

/**
 * Which keys to use, short, and where a key may come from, said as a fact (I-188): on the account's page and on a bot's. The page says nothing
 * of a quota that is more, or of what costs nothing, or of several accounts, since a provider's terms forbid getting around its limits.
 */
export function KeysNotes(): JSX.Element {
  const t = useTranslations('Keys.notes')
  return (
    <SettingsCard title={t('title')}>
      <ul className="grid list-disc gap-2 pl-5 text-sm">
        <li>{t('several')}</li>
        <li>{t('few')}</li>
        <li>{t('project')}</li>
      </ul>
      <p className="text-sm">
        {t('origin')} {t('terms')} {t('read')}
      </p>
      <ul className="flex flex-wrap gap-x-4 text-sm">
        {KEY_PROVIDERS.map((provider) => (
          <li key={provider.provider}>
            <a
              href={provider.termsUrl}
              target="_blank"
              rel="noreferrer"
              className="tap-line underline underline-offset-4"
            >
              {t('termsOf', { name: provider.name })}
            </a>
          </li>
        ))}
      </ul>
    </SettingsCard>
  )
}
