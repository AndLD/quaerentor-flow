import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { LegalFooter } from '@/components/legal/legal-footer'
import { routing } from '@/i18n/routing'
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
  const supportUrl = await readSupportUrl()

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider>
          {children}
          <LegalFooter supportUrl={supportUrl} />
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
