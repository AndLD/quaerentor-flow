import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { type GuideFacts, guidePath, WHERE_STEP } from '@/lib/guide/steps'

/**
 * What a copy of a public bot (task 25.6) lacks, said once it is made and leading to giving it: the copy is paused and has no channel and no key of its
 * own, so the guide's first question, where its posts go, comes next, and the key and the switching on after it.
 */
export function CopiedCard({ botId, facts }: { botId: string; facts: Pick<GuideFacts, 'geminiKey'> }): JSX.Element {
  const t = useTranslations('Bots.copied')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        {!facts.geminiKey && <li>{t('key')}</li>}
        <li>{t('where')}</li>
        <li>{t('on')}</li>
      </ul>
      <p className="text-sm text-muted-foreground">{t('sources')}</p>
      <Button asChild className="h-auto min-h-9 w-fit max-w-full whitespace-normal">
        <Link href={guidePath(WHERE_STEP, botId)}>{t('go')}</Link>
      </Button>
    </SettingsCard>
  )
}
