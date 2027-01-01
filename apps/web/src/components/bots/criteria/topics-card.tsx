import type { BotLanguage } from '@quaerentor/contracts'
import { type Limit, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { LanguageHint } from '@/components/bots/language-caution'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { newTopicDraft, type TopicDraft } from '@/lib/bots/criteria-draft'
import { TopicFields } from './topic-fields'
import type { ErrorOf } from './use-problem-text'
import { reached } from '@/lib/limits'

/** The topics of a bot, as many as its user's plan allows. */
export function TopicsCard({
  topics,
  limit,
  language,
  errorOf,
  onChange
}: {
  topics: readonly TopicDraft[]
  limit: Limit
  language: BotLanguage
  errorOf: ErrorOf
  onChange: (topics: readonly TopicDraft[]) => void
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const full = reached(topics.length, limit)
  return (
    <SettingsCard id="topics" title={t('topics')} lead={t('topicsLead')}>
      <LanguageHint language={language} />
      {topics.map((topic, index) => (
        <TopicFields
          key={topic.id}
          topic={topic}
          number={index + 1}
          language={language}
          removable={topics.length > 1}
          errorOf={errorOf}
          onChange={(changed) => {
            onChange(topics.map((other) => (other.id === changed.id ? changed : other)))
          }}
          onRemove={() => {
            onChange(topics.filter(({ id }) => id !== topic.id))
          }}
        />
      ))}
      <div className="grid justify-items-start gap-2">
        <Button
          variant="outline"
          type="button"
          disabled={full}
          onClick={() => {
            onChange([...topics, newTopicDraft()])
          }}
        >
          {t('addTopic')}
        </Button>
        <p className="text-sm text-muted-foreground">
          {full
            ? t('topicLimit', { limit })
            : limit === UNLIMITED
              ? t('topicsUsedUnlimited', { used: topics.length })
              : t('topicsUsed', { used: topics.length, limit })}
        </p>
      </div>
    </SettingsCard>
  )
}
