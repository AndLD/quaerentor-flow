import type { BotSource } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, type ReactNode, useId } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Link } from '@/i18n/navigation'
import { SourceFacts } from './source-facts'

/** What the bot takes from the library, each with the way to take it off the bot. */
export function ChosenCard({
  botId,
  sources,
  leavesOut,
  pending,
  action,
  onRemove,
  onMark
}: {
  botId: string
  sources: readonly BotSource[]
  /** The bot leaves out the media of Russia (I-94): what the user added is read all the same, and that is said beside it. */
  leavesOut: boolean
  pending: boolean
  /** What stands below the list, empty or not: the button that adds a source of one's own. */
  action: ReactNode
  onRemove: (source: BotSource) => void
  /** Switches the mark "Private" of a source (I-197). */
  onMark: (source: BotSource, isPrivate: boolean) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources')
  const russia = useTranslations('Bots.russia')
  const noteOf = ({ ofRussia, found }: BotSource): string | undefined => {
    if (!leavesOut || !ofRussia) return undefined
    return found ? russia('foundLeftOut') : russia('byHand')
  }
  return (
    <SettingsCard id="chosen-sources" title={t('chosen.title')} lead={t('chosen.lead')}>
      {sources.length > 0 && (
        <p data-selectable className="text-sm text-muted-foreground">
          {t.rich('chosen.privateNote', {
            library: (chunks) => (
              <Link href={`/app/bots/${botId}/library`} className="font-medium underline underline-offset-4">
                {chunks}
              </Link>
            )
          })}
        </p>
      )}
      {sources.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('chosen.none')}</p>
      ) : (
        <ul className="grid gap-4">
          {sources.map((source) => (
            <li key={`${source.kind} ${source.address}`} className="grid gap-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <SourceFacts
                  kind={source.kind}
                  name={source.name}
                  address={source.address}
                  note={noteOf(source)}
                  marks={[
                    ...(source.found ? [t('found')] : []),
                    ...(source.off ? [t('off')] : []),
                    ...(source.dead ? [t('dead')] : []),
                    ...(source.starter === true ? [t('starter')] : [])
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
              </div>
              <PrivateMark source={source} pending={pending} onMark={onMark} />
            </li>
          ))}
        </ul>
      )}
      {action}
    </SettingsCard>
  )
}

/** The checkbox "Private" of a source, with the line that says what stays when an entry of the library is shared (I-197). */
function PrivateMark({
  source,
  pending,
  onMark
}: {
  source: BotSource
  pending: boolean
  onMark: (source: BotSource, isPrivate: boolean) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources.chosen')
  const id = useId()
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
      <Checkbox
        id={id}
        checked={source.private}
        disabled={pending}
        aria-label={t('privateName', { name: source.name })}
        aria-describedby={source.private && source.shared ? `${id}-stays` : undefined}
        onCheckedChange={(checked) => {
          onMark(source, checked === true)
        }}
      />
      <Label htmlFor={id}>{t('private')}</Label>
      {source.private && source.shared && (
        <p id={`${id}-stays`} className="col-start-2 text-sm text-muted-foreground">
          {t('privateStays')}
        </p>
      )}
    </div>
  )
}
