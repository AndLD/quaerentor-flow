import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

export const CONTENT_ID = 'content'

export function SkipLink(): JSX.Element {
  const t = useTranslations('Common')
  return (
    <a
      href={`#${CONTENT_ID}`}
      className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-2"
    >
      {t('skipToContent')}
    </a>
  )
}
