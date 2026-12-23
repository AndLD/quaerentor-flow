'use client'

import { updateAccountSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useId, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { usePathname, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { TOUR_STOPS } from '@/lib/guide/steps'
import { WELCOME_PATH } from '@/lib/session/areas'

/**
 * The tour of the cabinet's parts (task 12.10): a card above the page that takes the user from page to page and says what each is for. It
 * covers nothing and holds no focus, so the page under it works as ever. Ending it is kept on the service.
 */
export function CabinetTour(): JSX.Element | null {
  const t = useTranslations('Guide.tour')
  const router = useRouter()
  const pathname = usePathname()
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [api] = useState(() => createApiClient())
  const [index, setIndex] = useState(0)
  const [moved, setMoved] = useState(false)
  const [ended, setEnded] = useState(false)
  const end = useApiForm({
    schema: updateAccountSchema,
    send: (body) => api.PATCH('/account', { body }),
    onSuccess: () => {
      setEnded(true)
      router.refresh()
    }
  })

  // A new stop is read out from its heading; the first one does not take the focus from the page
  useEffect(() => {
    if (moved) heading.current?.focus()
  }, [index, moved])

  const stop = TOUR_STOPS[index]
  if (ended || pathname === WELCOME_PATH || stop === undefined) return null
  const last = index === TOUR_STOPS.length - 1
  const go = (to: number): void => {
    setMoved(true)
    setIndex(to)
    const path = TOUR_STOPS[to]?.path
    if (path !== null && path !== undefined && path !== pathname) router.push(path)
  }

  return (
    <section aria-labelledby={headingId} className="mx-auto mb-6 w-full max-w-2xl">
      <Card className="border-primary-accent">
        <CardHeader>
          <p className="text-sm text-muted-foreground">{t('progress', { n: index + 1, total: TOUR_STOPS.length })}</p>
          <h2 id={headingId} ref={heading} tabIndex={-1} className="text-lg leading-none font-semibold">
            {t(`stops.${stop.id}.title`)}
          </h2>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p>{t(`stops.${stop.id}.text`)}</p>
          <div className="flex flex-wrap items-center gap-2">
            {index > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  go(index - 1)
                }}
              >
                {t('back')}
              </Button>
            )}
            {!last && (
              <Button
                onClick={() => {
                  go(index + 1)
                }}
              >
                {t('next')}
              </Button>
            )}
            <Button
              variant={last ? 'default' : 'ghost'}
              className={last ? undefined : 'ml-auto'}
              disabled={end.pending}
              onClick={() => void end.run({ tourDone: true })}
            >
              {last ? t('finish') : t('end')}
            </Button>
          </div>
          <FormFailure failure={end.failure} />
        </CardContent>
      </Card>
    </section>
  )
}
