import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { GUIDE_STEPS, type GuideFacts, type GuideGoal, type GuideStep, guidePath, stepsOf } from '@/lib/guide/steps'

/** The steps of the guide to real work with what the service has checked of each, and where the user is (task 21.6). */
export function GuideProgress({
  goal,
  step,
  facts,
  botId,
  steps = GUIDE_STEPS
}: {
  goal: GuideGoal
  step?: string
  facts: GuideFacts
  botId: string
  /** The steps of the guide; the registry's, unless a test adds one. */
  steps?: readonly GuideStep[]
}): JSX.Element {
  const t = useTranslations('Guide.real')
  return (
    <ol aria-label={t('stepsLabel')} className="grid gap-1 text-sm">
      {stepsOf(goal, steps).map((each, index) => {
        const done = each.done(facts)
        return (
          <li key={each.id} aria-current={each.id === step ? 'step' : undefined}>
            <Link
              data-bare-link
              href={guidePath(each.id, botId, goal)}
              className={`underline-offset-4 hover:underline ${each.id === step ? 'font-semibold' : ''}`}
            >
              {index + 1}. {t(`${each.id}.name`)}
            </Link>{' '}
            <span className={done ? 'text-success-text' : 'text-muted-foreground'}>{done ? t('done') : t('left')}</span>
          </li>
        )
      })}
    </ol>
  )
}
