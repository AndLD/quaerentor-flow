import { render, type RenderResult } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import type { Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'

export function renderIn(locale: Locale, node: ReactNode): RenderResult {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      {node}
    </NextIntlClientProvider>
  )
}
