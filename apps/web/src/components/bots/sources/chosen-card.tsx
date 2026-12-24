import type { BotSource } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { SourceFacts } from './source-facts'

/** What the bot takes from the library, each with the way to take it off the bot. */
export function ChosenCard({
  sources,
  leavesOut,
  pending,
  action,
  onRemove
}: {
  sources: readonly BotSource[]
  /** The bot leaves out the media of Russia (I-94): what the user added is read all the same, and that is said beside it. */
  leavesOut: boolean
  pending: boolean
  /** What stands below the list, empty or not: the button that adds a source of one's own. */
  action: ReactNode
  onRemove: (source: BotSource) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources')
  const russia = useTranslations('Bots.russia')
  const noteOf = ({ ofRussia, found }: BotSource): string | undefined => {
    if (!leavesOut || !ofRussia) return undefined
    return found ? russia('foundLeftOut') : russia('byHand')
  }
  return (
    <SettingsCard title={t('chosen.title')} lead={t('chosen.lead')}>
      {sources.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('chosen.none')}</p>
      ) : (
        <ul className="grid gap-4">
          {sources.map((source) => (
            <li key={`${source.kind} ${source.address}`} className="flex flex-wrap items-start justify-between gap-2">
              <SourceFacts
                kind={source.kind}
                name={source.name}
                address={source.address}
                note={noteOf(source)}
                marks={[
                  ...(source.found ? [t('found')] : []),
                  ...(source.off ? [t('off')] : []),
                  ...(source.dead ? [t('dead')] : [])
                ]}
              />
              <Button
                variant="outline"
                disabled={pending}
                aria-label={t('chosen.removeName', { name: source.name })}
                onClick={() => {
                  onRemove(source)
                }}
              >
                {t('chosen.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {action}
    </SettingsCard>
  )
}
