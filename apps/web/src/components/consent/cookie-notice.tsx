'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { COOKIE_CATEGORY, type Consent } from '@/lib/analytics/consent'

/**
 * The cookie notice with its categories: the essential one is always on, and analytics is off until the visitor allows it. The notice stays at
 * the foot of the page until they choose, and the footer's link brings it back.
 */
export function CookieNotice({
  consent,
  focus,
  onChoose
}: {
  consent: Consent | null
  /** Whether the notice moves the focus into itself: when the visitor asked for it, and not when it greets them. */
  focus: boolean
  onChoose: (choice: Consent) => void
}): JSX.Element {
  const t = useTranslations('Cookies')
  const titleId = useId()
  const analyticsId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [analytics, setAnalytics] = useState(consent?.analytics ?? false)

  useEffect(() => {
    if (focus) heading.current?.focus()
  }, [focus])

  return (
    <section
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto border-t bg-background p-4 shadow-lg"
    >
      <div className="mx-auto grid max-w-3xl gap-3">
        <h2 id={titleId} ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          {t('title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
        <ul className="grid gap-3 text-sm">
          <li className="flex items-start gap-2">
            <Checkbox id={`${analyticsId}-${COOKIE_CATEGORY.Essential}`} checked disabled className="mt-0.5" />
            <div className="grid gap-0.5">
              <Label htmlFor={`${analyticsId}-${COOKIE_CATEGORY.Essential}`}>{t('essential.label')}</Label>
              <p className="text-muted-foreground">{t('essential.text')}</p>
            </div>
          </li>
          <li className="flex items-start gap-2">
            <Checkbox
              id={`${analyticsId}-${COOKIE_CATEGORY.Analytics}`}
              checked={analytics}
              onCheckedChange={(checked) => {
                setAnalytics(checked === true)
              }}
              className="mt-0.5"
            />
            <div className="grid gap-0.5">
              <Label htmlFor={`${analyticsId}-${COOKIE_CATEGORY.Analytics}`}>{t('analytics.label')}</Label>
              <p className="text-muted-foreground">{t('analytics.text')}</p>
            </div>
          </li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              onChoose({ analytics: true })
            }}
          >
            {t('acceptAll')}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              onChoose({ analytics: false })
            }}
          >
            {t('essentialOnly')}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              onChoose({ analytics })
            }}
          >
            {t('save')}
          </Button>
        </div>
      </div>
    </section>
  )
}
