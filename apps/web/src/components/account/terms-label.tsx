import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { SITE_PATH } from '@/lib/site/pages'

/** "I accept the terms of use and the privacy policy", with each page linked; they open in a new tab, so that the form is kept. */
export function TermsLabel(): JSX.Element {
  const fields = useTranslations('Fields')
  return (
    <span>
      {fields.rich('terms.label', {
        terms: (chunks) => (
          <Link href={SITE_PATH.Terms} target="_blank" className="underline underline-offset-4">
            {chunks}
          </Link>
        ),
        privacy: (chunks) => (
          <Link href={SITE_PATH.Privacy} target="_blank" className="underline underline-offset-4">
            {chunks}
          </Link>
        )
      })}
    </span>
  )
}
