import { UNLIMITED, type Usage } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'

/** The plans the website has a name for; the id of any other plan is shown as it is. */
const PLAN_NAMES: readonly string[] = ['free']

function Figure({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="grid gap-1">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
    </div>
  )
}

/** The plan of the signed-in user, the bots they use of their limit and the runs they have left in the rolling 24 hours. */
export function LimitsCard({ usage }: { usage: Usage }): JSX.Element {
  const t = useTranslations('Limits')
  const plan = PLAN_NAMES.includes(usage.plan) ? t(`plans.${usage.plan}`) : usage.plan
  return (
    <section aria-labelledby="limits-title">
      <Card>
        <CardHeader>
          <h2 id="limits-title" className="text-lg leading-none font-semibold">
            {t('title', { plan })}
          </h2>
          <CardDescription>{t('runsHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Figure
              label={t('runsLeft')}
              value={
                usage.runsLeft === UNLIMITED || usage.limits.runsPer24Hours === UNLIMITED
                  ? t('unlimited')
                  : t('of', { value: usage.runsLeft, limit: usage.limits.runsPer24Hours })
              }
            />
            <Figure
              label={t('bots')}
              value={
                usage.limits.bots === UNLIMITED
                  ? t('ofUnlimited', { value: usage.botsUsed })
                  : t('of', { value: usage.botsUsed, limit: usage.limits.bots })
              }
            />
            <Figure label={t('sentenceLength')} value={t('characters', { count: usage.limits.sentenceLength })} />
            <Figure label={t('guestsPerBot')} value={String(usage.limits.guestsPerBot)} />
          </dl>
        </CardContent>
      </Card>
    </section>
  )
}
