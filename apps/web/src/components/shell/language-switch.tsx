'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Select } from '@/components/ui/select'
import { LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { usePathname, useRouter } from '@/i18n/navigation'

/** A select of the languages by their names; choosing one opens the same page in it, which saves the choice. */
export function LanguageSwitch(): JSX.Element {
  const current = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const t = useTranslations('Common')

  return (
    <Select
      aria-label={t('languageSwitch')}
      className="w-auto"
      value={current}
      onChange={(event) => {
        const locale = LOCALES.find((known) => known === event.target.value)
        if (locale !== undefined) router.replace(pathname, { locale })
      }}
    >
      {LOCALES.map((locale) => (
        <option key={locale} value={locale} lang={locale}>
          {LOCALE_NAMES[locale]}
        </option>
      ))}
    </Select>
  )
}
