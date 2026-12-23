import { TEMPLATE_PLACEHOLDER } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { writtenOf } from './use-post-text'

/** What each placeholder of a template becomes in the post. */
export function PlaceholderHelp(): JSX.Element {
  const t = useTranslations('Bots.post')
  return (
    <details className="text-sm">
      <summary className="min-h-6 cursor-pointer font-medium">{t('help')}</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {Object.values(TEMPLATE_PLACEHOLDER).map((name) => (
          <div key={name} className="contents">
            <dt>
              <code>{writtenOf([name])}</code>
            </dt>
            <dd className="text-muted-foreground">{t(`placeholder.${name}`)}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
