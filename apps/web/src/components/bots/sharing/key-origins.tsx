import type { RequestSecretStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/**
 * The keys of the bot's data requests and the addresses each is given for (task 22.4): a key is sent only there, and an editor who points a request elsewhere
 * leaves the key behind until the owner gives it again, which they confirm on the page of the items.
 */
export function KeyOrigins({ secrets }: { secrets: readonly RequestSecretStatus[] }): JSX.Element | null {
  const t = useTranslations('Sharing.window.keys')
  if (secrets.length === 0) return null
  return (
    <section aria-labelledby="share-keys" className="grid gap-2" data-testid="key-origins">
      <h3 id="share-keys" className="text-sm font-medium">
        {t('title')}
      </h3>
      <p className="text-sm">{t('lead')}</p>
      <ul className="grid gap-2">
        {secrets.map((secret) => (
          <li key={secret.name} className="grid min-w-0 gap-1 rounded-md border p-3 text-sm">
            <code className="break-all">{`{secret:${secret.name}}`}</code>
            <p data-selectable className="break-all">
              {secret.origins.length === 0 ? t('forNone') : t('givenFor', { origins: secret.origins.join(', ') })}
            </p>
            {secret.unbound.length > 0 && (
              <p role="status" className="break-all text-destructive" data-selectable>
                {t('unbound', { origins: secret.unbound.join(', ') })}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
