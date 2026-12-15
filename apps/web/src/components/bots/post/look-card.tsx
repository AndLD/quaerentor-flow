import { BOT_LANGUAGE, type BotLanguage } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { LOCALE_NAMES } from '@/i18n/locales'
import type { PostDraft, TopicLookDraft } from '@/lib/bots/post-draft'

/** What every channel of a bot shares in its posts: the language, and the icon and the note of each topic. */
export function LookCard({
  language,
  topics,
  onChange
}: {
  language: BotLanguage
  topics: readonly TopicLookDraft[]
  onChange: (change: Partial<PostDraft>) => void
}): JSX.Element {
  const t = useTranslations('Bots.post')
  const changeTopic = (changed: TopicLookDraft): void => {
    onChange({ topics: topics.map((topic) => (topic.id === changed.id ? changed : topic)) })
  }
  return (
    <SettingsCard title={t('look')} lead={t('lookLead')}>
      <SelectField
        name="language"
        label={t('language')}
        value={language}
        onChange={(event) => {
          onChange({ language: event.target.value as BotLanguage })
        }}
      >
        {Object.values(BOT_LANGUAGE).map((known) => (
          <option key={known} value={known} lang={known}>
            {LOCALE_NAMES[known]}
          </option>
        ))}
      </SelectField>
      {topics.map((topic) => (
        <fieldset key={topic.id} className="grid min-w-0 gap-4 rounded-md border p-4 sm:grid-cols-[6rem_1fr]">
          <legend className="px-1 font-medium break-words">{topic.name}</legend>
          <TextField
            name="icon"
            label={t('icon')}
            value={topic.icon}
            onChange={(event) => {
              changeTopic({ ...topic, icon: event.target.value })
            }}
          />
          <TextField
            name="note"
            label={t('note')}
            value={topic.note}
            onChange={(event) => {
              changeTopic({ ...topic, note: event.target.value })
            }}
          />
        </fieldset>
      ))}
    </SettingsCard>
  )
}
