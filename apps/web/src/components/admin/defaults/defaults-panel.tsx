import type { ServiceDefaults } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PlanLimitsForm } from './plan-limits-form'
import { ScheduleDefaultForm } from './schedule-default-form'

/** The defaults of the service (task 13.14): the schedule of a new bot, and the limits of each plan. */
export function DefaultsPanel({ defaults }: { defaults: ServiceDefaults }): JSX.Element {
  const t = useTranslations('AdminDefaults.plans')
  const names = useTranslations('Limits.plans')
  return (
    <div className="grid gap-8">
      <ScheduleDefaultForm times={defaults.schedule.times} />
      <section aria-label={t('title')} className="grid gap-4">
        <h2 className="text-lg font-semibold">{t('title')}</h2>
        <p className="text-muted-foreground">{t('lead')}</p>
        {defaults.plans.map(({ id, limits }) => (
          <PlanLimitsForm key={id} id={id} name={names.has(id) ? names(id) : id} limits={limits} />
        ))}
      </section>
    </div>
  )
}
