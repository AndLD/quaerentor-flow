import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { GUIDE_GOAL, type GuideGoal, guidePath, stepsOf } from '@/lib/guide/steps'

/** The first question of the guide: where the posts go, to the user in Telegram or to a channel of theirs (task 21.6). */
export function WhereStep({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Guide.real.where')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.values(GUIDE_GOAL).map((goal: GuideGoal) => (
          <div key={goal} className="grid content-start gap-2">
            <h3 className="font-medium">{t(`${goal}.title`)}</h3>
            <p className="text-sm text-muted-foreground">{t(`${goal}.text`, { steps: stepsOf(goal).length })}</p>
            <Button asChild className="h-auto min-h-9 w-fit max-w-full whitespace-normal">
              <Link href={guidePath('key', botId, goal)}>{t(`${goal}.choose`)}</Link>
            </Button>
          </div>
        ))}
      </div>
    </SettingsCard>
  )
}
