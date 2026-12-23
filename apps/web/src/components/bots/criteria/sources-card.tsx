import { SOURCE_KIND } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Link } from '@/i18n/navigation'
import { editorPath } from '@/lib/bots/bot-editors'
import type { CriteriaDraft, SourceDraft } from '@/lib/bots/criteria-draft'
import type { ErrorOf } from './use-problem-text'

function SourceSwitch({
  source,
  disabled,
  invalid,
  hint,
  onChange
}: {
  source: SourceDraft
  disabled: boolean
  invalid: boolean
  hint: string
  onChange: (enabled: boolean) => void
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const id = useId()
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
      <Checkbox
        id={id}
        checked={source.enabled}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={`${id}-hint`}
        onCheckedChange={(checked) => {
          onChange(checked === true)
        }}
      />
      <Label htmlFor={id}>{t(`source.${source.kind}`)}</Label>
      <p id={`${id}-hint`} className="col-start-2 text-sm text-muted-foreground">
        {hint}
      </p>
    </div>
  )
}

/** The sources a run asks, switched on and off, and the domains none of them uses. The library's are chosen on a page of their own. */
export function SourcesCard({
  botId,
  sources,
  blocked,
  searches,
  hasTavilyKey,
  errorOf,
  onChange
}: {
  botId: string
  sources: readonly SourceDraft[]
  blocked: string
  searches: number
  hasTavilyKey: boolean
  errorOf: ErrorOf
  onChange: (change: Partial<CriteriaDraft>) => void
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const noSource = errorOf('sources')
  return (
    <SettingsCard title={t('sources')} lead={t('sourcesLead', { searches })}>
      {sources.map((source) => {
        // A run of a source whose key is missing fails, so it cannot be switched on without one
        const keyless = source.kind === SOURCE_KIND.Tavily && !hasTavilyKey
        return (
          <SourceSwitch
            key={source.id}
            source={source}
            disabled={keyless && !source.enabled}
            invalid={noSource !== undefined}
            hint={keyless ? t('noTavilyKey') : t(`sourceHint.${source.kind}`)}
            onChange={(enabled) => {
              onChange({ sources: sources.map((other) => (other.id === source.id ? { ...other, enabled } : other)) })
            }}
          />
        )
      })}
      <Link
        href={editorPath(botId, 'sources')}
        className="tap-line text-sm font-medium underline-offset-4 hover:underline"
      >
        {t('library')}
      </Link>
      {noSource !== undefined && <p className="text-sm text-destructive">{noSource}</p>}
      <TextAreaField
        name="blocked"
        label={t('blocked')}
        hint={t('blockedHint')}
        value={blocked}
        error={errorOf('blocked')}
        onChange={(event) => {
          onChange({ blocked: event.target.value })
        }}
      />
    </SettingsCard>
  )
}
