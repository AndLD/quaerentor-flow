'use client'

import { API_ERROR_CODE, type Bot, updateBotSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextAreaField } from '@/components/account/text-area-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { type CriteriaDraft, criteriaDraftOf, searchesOf, withCriteria } from '@/lib/bots/criteria-draft'
import { type CriteriaProblems, criteriaProblemsOf } from '@/lib/bots/criteria-problems'
import { useApiForm } from '@/lib/forms/use-api-form'
import { ExclusionsCard } from './exclusions-card'
import { SourcesCard } from './sources-card'
import { TopicsCard } from './topics-card'
import { useProblemText } from './use-problem-text'

const DESCRIPTION_MAX = 2000

/** The search criteria of a bot, saved together as a new version of its configuration over the version the page has read. */
export function CriteriaForm({
  bot,
  topicLimit,
  hasTavilyKey
}: {
  bot: Bot
  topicLimit: number
  hasTavilyKey: boolean
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const [api] = useState(() => createApiClient())
  const [{ version, configuration }, setBase] = useState<Pick<Bot, 'version' | 'configuration'>>(bot)
  const [draft, setDraft] = useState<CriteriaDraft>(() => criteriaDraftOf(configuration))
  const [problems, setProblems] = useState<CriteriaProblems>({})
  const [saved, setSaved] = useState(false)
  const errorOf = useProblemText(problems)

  const form = useApiForm({
    schema: updateBotSchema,
    send: (body) => api.PUT('/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer) => {
      setBase(answer)
      setDraft(criteriaDraftOf(answer.configuration))
      setSaved(true)
      router.refresh()
    }
  })

  // The form is long: a refused save goes to the first field that is wrong
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [problems])

  const refused = Object.keys(problems).length > 0 || form.invalid.length > 0

  const change = (part: Partial<CriteriaDraft>): void => {
    setSaved(false)
    setDraft((current) => ({ ...current, ...part }))
  }

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        const changed = withCriteria(configuration, draft)
        const found = criteriaProblemsOf(draft, changed)
        setProblems(found)
        if (Object.keys(found).length === 0) void form.run({ version, configuration: changed })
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
        sources={draft.sources}
        blocked={draft.blocked}
        searches={searchesOf(draft)}
        hasTavilyKey={hasTavilyKey}
        errorOf={errorOf}
        onChange={change}
      />
      <div className="grid gap-2">
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
        <FormStatus text={saved ? t('saved') : null} />
        <FormFailure failure={refused ? API_ERROR_CODE.ValidationFailed : form.failure} />
      </div>
    </form>
  )
}
