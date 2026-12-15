'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { Link, usePathname } from '@/i18n/navigation'

/** Links to the same page in each language; following one saves the choice. */
export function LanguageSwitch(): JSX.Element {
  const current = useLocale()
  const pathname = usePathname()
  const t = useTranslations('Common')

  return (
    <nav aria-label={t('languageSwitch')} className="flex gap-1">
      {LOCALES.map((locale) => (
        <Button key={locale} asChild size="sm" variant={locale === current ? 'outline' : 'ghost'}>
          <Link href={pathname} locale={locale} lang={locale} aria-current={locale === current ? 'true' : undefined}>
            <span aria-hidden="true">{locale.toUpperCase()}</span>
            <span className="sr-only">{LOCALE_NAMES[locale]}</span>
          </Link>
        </Button>
      ))}
    </nav>
  )
}
