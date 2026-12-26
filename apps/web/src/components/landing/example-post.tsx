'use client'

import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useSyncExternalStore } from 'react'
import { TelegramText } from '@/components/bots/post/telegram-text'
import { Button } from '@/components/ui/button'
import { type Locale, localeOf } from '@/i18n/locales'
import { Link } from '@/i18n/navigation'
import { keepExample } from '@/lib/site/kept-example'
import { SITE_PATH } from '@/lib/site/pages'
import { samplePostOf, type ExampleSubject } from '@/lib/site/sample-posts'

const neverChanges = (): (() => void) => () => undefined

/** The day of a sample, written in the visitor's language; the day is a calendar date, so no time zone moves it. */
const DATE_LOCALE: Readonly<Record<Locale, string>> = {
  uk: 'uk-UA',
  en: 'en-GB',
  ru: 'ru-RU',
  fr: 'fr-FR',
  de: 'de-DE',
  pl: 'pl-PL'
}

const dayOf = (madeAt: string, locale: Locale): string =>
  new Intl.DateTimeFormat(DATE_LOCALE[locale], { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${madeAt}T00:00:00Z`)
  )

/**
 * The post of an example as Telegram shows it, made by a run and kept with its date, and the press that leads to the sign-up with the example
 * kept for the first setup (task 21.11). The press is missing while the sign-up is off. Telegram's text is parsed by the browser, so the post
 * shows once the page is in it.
 */
export function ExamplePost({ subject, signUpOpen }: { subject: ExampleSubject; signUpOpen: boolean }): JSX.Element {
  const t = useTranslations('Landing.examples')
  const locale = localeOf(useLocale())
  const inBrowser = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false
  )
  const sample = samplePostOf(subject, locale)
  return (
    <figure className="grid gap-3" data-testid={`example-post-${subject}`}>
      <div className="grid min-w-0 gap-2 rounded-lg border bg-background p-3">
        {inBrowser ? <TelegramText html={sample.body} /> : <p className="text-sm text-muted-foreground">…</p>}
      </div>
      <figcaption className="text-sm text-muted-foreground">
        {t('madeAt', { date: dayOf(sample.madeAt, locale) })}
      </figcaption>
      {signUpOpen && (
        <Button asChild variant="outline" className="w-fit">
          <Link
            href={SITE_PATH.SignUp}
            onClick={() => {
              keepExample(subject)
            }}
          >
            {t('make')}
          </Link>
        </Button>
      )}
    </figure>
  )
}
