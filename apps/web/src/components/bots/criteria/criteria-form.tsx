'use client'

import type { Bot, Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { type CriteriaDraft, criteriaDraftOf, searchesOf, withCriteria } from '@/lib/bots/criteria-draft'
import { type CriteriaProblems, criteriaProblemsOf } from '@/lib/bots/criteria-problems'
import { useBotSave, useProblemFocus } from '@/lib/bots/use-bot-save'
import { ExclusionsCard } from './exclusions-card'
import { SourcesCard } from './sources-card'
import { TopicsCard } from './topics-card'
import { useProblemText } from './use-problem-text'

const DESCRIPTION_MAX = 2000

/** The search criteria of a bot, saved together. */
export function CriteriaForm({
  bot,
  topicLimit,
  hasTavilyKey
}: {
  bot: Bot
  topicLimit: Limit
  hasTavilyKey: boolean
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const [draft, setDraft] = useState<CriteriaDraft>(() => criteriaDraftOf(bot.configuration))
  const [problems, setProblems] = useState<CriteriaProblems>({})
  const errorOf = useProblemText(problems)
  const formRef = useProblemFocus(problems)
  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setDraft(criteriaDraftOf(configuration))
    }
  })

  const change = (part: Partial<CriteriaDraft>): void => {
    save.touch()
    setDraft((current) => ({ ...current, ...part }))
  }

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        const changed = withCriteria(save.configuration, draft)
        const found = criteriaProblemsOf(draft, changed)
        setProblems(found)
        if (Object.keys(found).length === 0) save.save(changed)
      }}
    >
      <SettingsCard title={t('description')} lead={t('descriptionLead')}>
        <TextAreaField
          name="description"
          label={t('descriptionLabel')}
          maxLength={DESCRIPTION_MAX}
          value={draft.description}
          error={errorOf('description')}
          onChange={(event) => {
            change({ description: event.target.value })
          }}
        />
      </SettingsCard>
      <TopicsCard
        topics={draft.topics}
        limit={topicLimit}
        language={bot.configuration.language}
        errorOf={errorOf}
        onChange={(topics) => {
          change({ topics })
        }}
      />
      <ExclusionsCard
        groups={draft.groups}
        errorOf={errorOf}
        onChange={(groups) => {
          change({ groups })
        }}
      />
      <SourcesCard
        botId={bot.id}
        sources={draft.sources}
        blocked={draft.blocked}
        searches={searchesOf(draft)}
        hasTavilyKey={hasTavilyKey}
        errorOf={errorOf}
        onChange={change}
      />
      <SaveBar save={save} refused={Object.keys(problems).length > 0} />
    </form>
  )
}
