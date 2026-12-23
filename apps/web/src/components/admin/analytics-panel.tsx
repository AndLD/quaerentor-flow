import { ExternalLinkIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { ANALYTICS_EVENT } from '@/lib/analytics/events'

/** The events of the sign-up funnel, in its order, each with the key of its description. */
const EVENTS = [ANALYTICS_EVENT.SignUpSubmitted, ANALYTICS_EVENT.EmailConfirmed, ANALYTICS_EVENT.SignedIn] as const

/** The link to the statistics in Umami (nowhere while Umami is not set), and the list of what the website sends it. */
export function AnalyticsPanel({ dashboardUrl }: { dashboardUrl: string | null }): JSX.Element {
  const t = useTranslations('Admin.analyticsPage')
  return (
    <>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">{t('statistics')}</h2>
        </CardHeader>
        <CardContent className="grid gap-3">
          {dashboardUrl === null ? (
            <p role="status" className="text-muted-foreground">
              {t('notSet')}
            </p>
          ) : (
            <>
              <p className="text-muted-foreground">{t('measured')}</p>
              <a
                href={dashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-fit items-center gap-2 underline underline-offset-4"
              >
                {t('open')}
                <ExternalLinkIcon aria-hidden="true" className="size-4" />
              </a>
            </>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">{t('events')}</h2>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3">
            {EVENTS.map((name) => (
              <div key={name} className="grid gap-0.5">
                <dt className="font-mono text-sm">{name}</dt>
                <dd className="text-muted-foreground">{t(`event.${name}`)}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </>
  )
}
