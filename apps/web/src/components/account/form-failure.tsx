import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { type Failure } from '@/lib/forms/failure'
import { FAILURE_TEXT } from '@/lib/forms/failure-text'

/** What went wrong with a form's request, in the page's language; it is announced when it appears. */
export function FormFailure({ failure }: { failure: Failure | null }): JSX.Element | null {
  const t = useTranslations('Errors')
  if (failure === null) return null
  return (
    <p role="alert" data-selectable className="text-sm text-destructive">
      {t(FAILURE_TEXT[failure])}
    </p>
  )
}
