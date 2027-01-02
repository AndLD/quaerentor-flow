import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import type { JSX, ReactNode } from 'react'
import { ErrorReporting } from '@/components/errors/error-reporting'
import { ConsentProvider } from '@/components/consent/consent-provider'
import { LegalFooter } from '@/components/legal/legal-footer'
import { UnlessInvitation } from '@/components/site/unless-invitation'
import { clientMessages } from '@/i18n/client-messages'
import type { Messages } from '@/i18n/messages'
import { routing } from '@/i18n/routing'
import { CONSENT_COOKIE, parseConsent } from '@/lib/analytics/consent'
import { readUmami } from '@/lib/analytics/umami'
import { readReporting } from '@/lib/errors/read-reporting'
import { readSearchSettings } from '@/lib/site/search'
import { readSupportUrl } from '@/lib/site/support-link'
import '../globals.css'

/** The title, and Search Console's verification tag while the deployment has its token: the same token as the DNS record, for an owner who prefers the tag. */
export async function generateMetadata(): Promise<Metadata> {
  const settings = await readSearchSettings()
  return {
    title: 'Quaerentor Flow',
    appleWebApp: { title: 'Quaerentor Flow' },
    ...(settings?.token ? { verification: { google: settings.token } } : {})
  }
}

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
  // The messages of the request, with the texts that an admin set (task 14.10)
  const [supportUrl, umami, reporting, jar, shipped] = await Promise.all([
    readSupportUrl(),
    readUmami(),
    readReporting(),
    cookies(),
    getMessages()
  ])
  const consent = parseConsent(jar.get(CONSENT_COOKIE)?.value)

  return (
    <html lang={locale}>
      <body>
        {reporting !== null && <ErrorReporting dsn={reporting.dsn} version={reporting.version} />}
        <NextIntlClientProvider messages={clientMessages(shipped as Messages)}>
          <ConsentProvider initial={consent} umami={umami}>
            {children}
            <UnlessInvitation>
              <LegalFooter supportUrl={supportUrl} />
            </UnlessInvitation>
          </ConsentProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
