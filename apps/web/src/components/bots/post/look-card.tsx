import {
  BOT_LANGUAGE,
  offeredLanguages,
  type BotLanguage,
  MAX_ITEM_LIMIT,
  type ReaderLanguageCode
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { SelectField } from '@/components/account/select-field'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { EmojiField } from '@/components/bots/emoji-field'
import { LanguageHint, useLanguageCaution } from '@/components/bots/language-caution'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { LOCALE_NAMES } from '@/i18n/locales'
import type { PostDraft, TopicLookDraft } from '@/lib/bots/post-draft'
import { ITEM_LIMIT_FIELD, topicLimitField } from '@/lib/bots/post-problems'
import { hasServiceTextsOfAnother, withServiceTextsIn } from '@/lib/bots/service-texts'
import type { PostErrorOf } from './use-post-text'

/** What every channel of a bot shares in its posts: the language and its notes, the most items, and each topic's icon and note. */
export function LookCard({
  draft,
  errorOf,
  onChange,
  readerLanguages = []
}: {
  draft: PostDraft
  errorOf: PostErrorOf
  onChange: (change: Partial<PostDraft>) => void
  /** The languages of the readers who get the bot's posts: a language of the posts that differs from some of them is warned of, and stops nothing */
  readerLanguages?: readonly ReaderLanguageCode[]
}): JSX.Element {
  // Asked after a change of the language, while a template holds a text the service gave in another one
  const [asking, setAsking] = useState(false)
  const cautionOf = useLanguageCaution(draft.language)
  const { language, itemLimit, languageNotes, topics } = draft
  const t = useTranslations('Bots.post')
  const names = useTranslations('AdminReaders.languages')
  const otherReaders = readerLanguages.filter((reads) => reads !== language).length
  const changeTopic = (changed: TopicLookDraft): void => {
    onChange({ topics: topics.map((topic) => (topic.id === changed.id ? changed : topic)) })
  }
  return (
    <SettingsCard id="look" title={t('look')} lead={t('lookLead')}>
      <SelectField
        name="language"
        label={t('language')}
        value={language}
        onChange={(event) => {
          const chosen = event.target.value as BotLanguage
          setAsking(hasServiceTextsOfAnother(draft.destinations, chosen))
          onChange({ language: chosen })
        }}
      >
        {offeredLanguages().map((known) => (
          <option key={known} value={known} lang={known}>
            {LOCALE_NAMES[known]}
          </option>
        ))}
      </SelectField>
      {otherReaders > 0 && (
        <p role="status" data-testid="readers-language-warning" className="text-sm text-warning-text">
          {t('readersLanguage', { count: otherReaders, language: names(language) })}
        </p>
      )}
      {asking && (
        <div className="grid gap-2 rounded-md border border-warning p-3">
          <p role="status" className="text-sm">
            {t('serviceTexts', { language })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setAsking(false)
                onChange({ destinations: withServiceTextsIn(draft.destinations, language) })
              }}
            >
              {t('serviceTextsChange')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setAsking(false)
              }}
            >
              {t('serviceTextsKeep')}
            </Button>
          </div>
        </div>
      )}
      {/* The notes are of the language check, which a bot that writes in Ukrainian or in Russian has */}
      {(language === BOT_LANGUAGE.Ukrainian || language === BOT_LANGUAGE.Russian) && (
        <TextAreaField
          name="languageNotes"
          label={t('languageNotes')}
          hint={t('languageNotesHint')}
          value={languageNotes}
          onChange={(event) => {
            onChange({ languageNotes: event.target.value })
          }}
        />
      )}
      <TextField
        name="itemLimit"
        label={t('itemLimit')}
        hint={t('itemLimitHint', { limit: MAX_ITEM_LIMIT })}
        inputMode="numeric"
        value={itemLimit}
        error={errorOf(ITEM_LIMIT_FIELD)}
        onChange={(event) => {
          onChange({ itemLimit: event.target.value })
        }}
      />
      {topics.length > 0 && <LanguageHint language={language} />}
      {topics.map((topic) => (
        <fieldset key={topic.id} className="grid min-w-0 gap-4 rounded-md border p-4 sm:grid-cols-[6rem_1fr]">
          <legend data-selectable className="px-1 font-medium break-words">
            {topic.name}
          </legend>
          <EmojiField
            name="icon"
            label={t('icon')}
            value={topic.icon}
            onChange={(icon) => {
              changeTopic({ ...topic, icon })
            }}
          />
          <TextField
            name="note"
            label={t('note')}
            value={topic.note}
            caution={cautionOf(topic.note)}
            onChange={(event) => {
              changeTopic({ ...topic, note: event.target.value })
            }}
          />
          <div className="sm:col-span-2">
            <TextField
              name="topicItemLimit"
              label={t('topicItemLimit')}
              hint={t('topicItemLimitHint', { limit: MAX_ITEM_LIMIT })}
              inputMode="numeric"
              value={topic.itemLimit}
              error={errorOf(topicLimitField(topic.id))}
              onChange={(event) => {
                changeTopic({ ...topic, itemLimit: event.target.value })
              }}
            />
          </div>
        </fieldset>
      ))}
    </SettingsCard>
  )
}
