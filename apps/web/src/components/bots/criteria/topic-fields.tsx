import type { BotLanguage } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { useLanguageCaution } from '@/components/bots/language-caution'
import { Button } from '@/components/ui/button'
import { type SectionDraft, sectionField, type TopicDraft, withNewPart, withoutPart } from '@/lib/bots/criteria-draft'
import type { ErrorOf } from './use-problem-text'

const NAME_MAX = 100

interface SectionProps {
  readonly topicId: string
  readonly section: SectionDraft
  readonly errorOf: ErrorOf
  readonly onChange: (section: SectionDraft) => void
}

/** The words and the queries of a topic, or of a part of it. */
function SectionFields({ topicId, section, errorOf, onChange }: SectionProps): JSX.Element {
  const t = useTranslations('Bots.criteria')
  return (
    <>
      <TextAreaField
        name="words"
        label={t('words')}
        hint={t('wordsHint')}
        value={section.words}
        error={errorOf(sectionField(topicId, section.id, 'words'))}
        onChange={(event) => {
          onChange({ ...section, words: event.target.value })
        }}
      />
      <TextAreaField
        name="queries"
        label={t('queries')}
        hint={t('queriesHint')}
        value={section.queries}
        error={errorOf(sectionField(topicId, section.id, 'queries'))}
        onChange={(event) => {
          onChange({ ...section, queries: event.target.value })
        }}
      />
    </>
  )
}

function PartFields({
  number,
  language,
  onRemove,
  ...props
}: SectionProps & { number: number; language: BotLanguage; onRemove: () => void }): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const cautionOf = useLanguageCaution(language)
  const { topicId, section, errorOf, onChange } = props
  return (
    <fieldset className="grid min-w-0 gap-4 border-l-2 pl-4">
      <legend className="mb-2 text-sm font-medium">{t('part', { number })}</legend>
      <TextField
        name="partName"
        label={t('partName')}
        maxLength={NAME_MAX}
        value={section.name}
        error={errorOf(sectionField(topicId, section.id, 'name'))}
        caution={cautionOf(section.name)}
        onChange={(event) => {
          onChange({ ...section, name: event.target.value })
        }}
      />
      <SectionFields {...props} />
      <Button variant="ghost" size="sm" type="button" className="justify-self-start" onClick={onRemove}>
        {t('removePart', { number })}
      </Button>
    </fieldset>
  )
}

/** A topic of the criteria: its name, and its words and queries, or those of each of its parts. */
export function TopicFields({
  topic,
  number,
  language,
  removable,
  errorOf,
  onChange,
  onRemove
}: {
  topic: TopicDraft
  number: number
  language: BotLanguage
  removable: boolean
  errorOf: ErrorOf
  onChange: (topic: TopicDraft) => void
  onRemove: () => void
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const cautionOf = useLanguageCaution(language)
  const changeSection = (changed: SectionDraft): void => {
    onChange({ ...topic, sections: topic.sections.map((section) => (section.id === changed.id ? changed : section)) })
  }
  return (
    <fieldset className="grid min-w-0 gap-4 rounded-md border p-4">
      <legend className="px-1 font-medium">{t('topic', { number })}</legend>
      <TextField
        name="topicName"
        label={t('topicName')}
        maxLength={NAME_MAX}
        value={topic.name}
        error={errorOf(`${topic.id}.name`)}
        caution={cautionOf(topic.name)}
        onChange={(event) => {
          onChange({ ...topic, name: event.target.value })
        }}
      />
      {topic.sections.map((section, index) => {
        const props = { topicId: topic.id, section, errorOf, onChange: changeSection }
        return topic.inParts ? (
          <PartFields
            key={section.id}
            {...props}
            number={index + 1}
            language={language}
            onRemove={() => {
              onChange(withoutPart(topic, section.id))
            }}
          />
        ) : (
          <SectionFields key={section.id} {...props} />
        )
      })}
      <div className="flex flex-wrap gap-2">
        {!topic.hasFixedItems && (
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => {
              onChange(withNewPart(topic))
            }}
          >
            {topic.inParts ? t('addPart') : t('split')}
          </Button>
        )}
        {removable && (
          <Button variant="ghost" size="sm" type="button" onClick={onRemove}>
            {t('removeTopic', { number })}
          </Button>
        )}
      </div>
    </fieldset>
  )
}
