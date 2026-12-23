import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { ConsentProvider } from '@/components/consent/consent-provider'
import { LegalFooter } from '@/components/legal/legal-footer'
import { routing } from '@/i18n/routing'
import { CONSENT_COOKIE, parseConsent } from '@/lib/analytics/consent'
import { readUmami } from '@/lib/analytics/umami'
import { readSupportUrl } from '@/lib/site/support-link'
import '../globals.css'

export const metadata: Metadata = { title: 'Quaerentor Flow', appleWebApp: { title: 'Quaerentor Flow' } }

/** The browser's chrome takes the page's background in each theme. */
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1321' }
  ]
}

export default async function LocaleLayout({
  children,
  params
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  const [supportUrl, umami, jar] = await Promise.all([readSupportUrl(), readUmami(), cookies()])
  const consent = parseConsent(jar.get(CONSENT_COOKIE)?.value)

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider>
          <ConsentProvider initial={consent} umami={umami}>
            {children}
            <LegalFooter supportUrl={supportUrl} />
          </ConsentProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
