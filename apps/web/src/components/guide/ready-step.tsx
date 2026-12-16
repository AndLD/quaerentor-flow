import { API_KEY_PROVIDER, type Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { onboardingPath } from '@/lib/guide/steps'
import type { readKeys } from '@/lib/keys/read-keys'

type Keys = Awaited<ReturnType<typeof readKeys>>

/** What the first bot still needs before a run: the model's key, which writes the post, and a channel to send it to. */
export function ReadyStep({ bot, keys }: { bot: Bot; keys: Keys }): JSX.Element {
  const t = useTranslations('Guide.ready')
  const missing = [
    ...(keys.some((key) => key.provider === API_KEY_PROVIDER.Gemini) ? [] : (['keys'] as const)),
    ...(bot.configuration.destinations.length > 0 ? [] : (['channel'] as const))
  ]
  const { times } = bot.configuration.schedule

  return (
    <SettingsCard title={missing.length === 0 ? t('title') : t('almost')}>
      {missing.length === 0 ? (
        <>
          <p>{t('lead', { name: bot.name, times: times.join(', ') })}</p>
          <p>{t('try')}</p>
        </>
      ) : (
        <>
          <p>{t('missing', { name: bot.name })}</p>
          <ul className="grid list-disc gap-2 pl-5">
            {missing.map((what) => (
              <li key={what}>
                <Link href={onboardingPath(what, bot.id)} className="font-medium underline underline-offset-4">
                  {t(`need.${what}`)}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </SettingsCard>
  )
}
