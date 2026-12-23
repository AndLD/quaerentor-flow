'use client'

import { useTranslations } from 'next-intl'
import type { ComponentProps, JSX } from 'react'
import { useConsent } from './consent-provider'

/** The footer's way back to the cookie notice, so that a choice can be changed; nowhere while no tool beyond the essential cookies is set. */
export function CookieSettingsButton(
  props: Omit<ComponentProps<'button'>, 'type' | 'onClick' | 'children'>
): JSX.Element | null {
  const t = useTranslations('Cookies')
  const { available, reopen } = useConsent()
  if (!available) return null
  return (
    <button {...props} type="button" onClick={reopen}>
      {t('settings')}
    </button>
  )
}
