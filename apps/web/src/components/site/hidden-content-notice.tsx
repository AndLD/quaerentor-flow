import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** The notice an admin who previews hidden content reads over it: visitors do not see the content, nor this. */
export function HiddenContentNotice(): JSX.Element {
  const t = useTranslations('HiddenContent')
  return (
    <p role="note" data-testid="hidden-content-notice" className="rounded-lg border border-dashed px-4 py-3 text-sm">
      <strong>{t('title')}</strong> {t('text')}
    </p>
  )
}
