import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { type GuideFacts, type GuideGoal, guidePath, stepsLeft } from '@/lib/guide/steps'

/** The steps to real work that the service has not checked yet on a bot that is on its way there, and the way to go on (task 21.6). */
export function StepsLeftCard({
  botId,
  goal,
  facts
}: {
  botId: string
  goal: GuideGoal
  facts: GuideFacts
}): JSX.Element | null {
  const t = useTranslations('Guide.real')
  const left = stepsLeft(goal, facts)
  const [first] = left
  if (first === undefined) return null
  return (
    <SettingsCard title={t('leftOnBot.title')} lead={t('leftOnBot.lead')}>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        {left.map(({ id }) => (
          <li key={id}>
            <Link href={guidePath(id, botId, goal)} className="underline underline-offset-4">
              {t(`${id}.name`)}
            </Link>
          </li>
        ))}
      </ul>
      <Button asChild className="h-auto min-h-9 w-fit max-w-full whitespace-normal">
        <Link href={guidePath(first.id, botId, goal)}>{t('leftOnBot.go')}</Link>
      </Button>
    </SettingsCard>
  )
}
