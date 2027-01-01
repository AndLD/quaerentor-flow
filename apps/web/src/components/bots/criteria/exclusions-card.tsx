import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { type GroupDraft, newGroupDraft } from '@/lib/bots/criteria-draft'
import type { ErrorOf } from './use-problem-text'

const NAME_MAX = 100

/** The excluding groups: what an item must not be about. */
export function ExclusionsCard({
  groups,
  errorOf,
  onChange
}: {
  groups: readonly GroupDraft[]
  errorOf: ErrorOf
  onChange: (groups: readonly GroupDraft[]) => void
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const change = (changed: GroupDraft): void => {
    onChange(groups.map((group) => (group.key === changed.key ? changed : group)))
  }
  return (
    <SettingsCard id="exclusions" title={t('exclusions')} lead={t('exclusionsLead')}>
      {groups.map((group, index) => (
        <fieldset key={group.key} className="grid min-w-0 gap-4 rounded-md border p-4">
          <legend className="px-1 font-medium">{t('group', { number: index + 1 })}</legend>
          <TextField
            name="groupName"
            label={t('groupName')}
            maxLength={NAME_MAX}
            value={group.group}
            error={errorOf(`${group.key}.group`)}
            onChange={(event) => {
              change({ ...group, group: event.target.value })
            }}
          />
          <TextAreaField
            name="groupWords"
            label={t('groupWords')}
            hint={t('groupWordsHint')}
            value={group.words}
            error={errorOf(`${group.key}.words`)}
            onChange={(event) => {
              change({ ...group, words: event.target.value })
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className="justify-self-start"
            onClick={() => {
              onChange(groups.filter(({ key }) => key !== group.key))
            }}
          >
            {t('removeGroup', { number: index + 1 })}
          </Button>
        </fieldset>
      ))}
      <Button
        variant="outline"
        type="button"
        className="justify-self-start"
        onClick={() => {
          onChange([...groups, newGroupDraft()])
        }}
      >
        {t('addGroup')}
      </Button>
    </SettingsCard>
  )
}
