'use client'

import {
  BOT_LANGUAGE,
  type Bot,
  type BotLanguage,
  MAX_ITEM_LIMIT,
  SETUP_STEP,
  type TestMode
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SelectField } from '@/components/account/select-field'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { sectionField, type TopicDraft } from '@/lib/bots/criteria-draft'
import { type QuickDraft, quickDraftOf, quickTopicsOf, withQuick } from '@/lib/bots/quick-draft'
import { startTestRun } from '@/lib/bots/start-test'
import { useBotSave } from '@/lib/bots/use-bot-save'
import { markSetup } from '@/lib/setup/mark'

const LINK = 'tap-line w-fit font-medium underline underline-offset-4'

/** Whether another test run can be made now. */
export const canTestAgain = (mode: TestMode): boolean =>
  !mode.closed && !mode.regionRefused && mode.ready && mode.leftToday > 0 && mode.serviceOpensAt === undefined

/** The few settings that change a test post the most, saved, then a new test run (task 21.5). */
export function QuickChangeForm({ bot, mode }: { bot: Bot; mode: TestMode }): JSX.Element {
  const t = useTranslations('Test.next.change')
  const languages = useTranslations('Idea.languages')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [draft, setDraft] = useState<QuickDraft>(() => quickDraftOf(bot.configuration, t('leftOutName')))
  const [invalid, setInvalid] = useState<readonly string[]>([])
  const [starting, setStarting] = useState(false)
  const [notStarted, setNotStarted] = useState(false)

  const save = useBotSave(bot, {
    onSaved: () => {
      markSetup(SETUP_STEP.ChangedAndRetried)
      void startTestRun(api, bot.id).then(({ data }) => {
        setStarting(false)
        if (data === undefined) setNotStarted(true)
        else router.push(`/app/bots/${bot.id}/runs/${data.id}`)
      })
    },
    // The page shows the refusal
    onRefused: () => {
      setStarting(false)
      return false
    }
  })

  const changeTopic = (id: string, changed: Partial<{ name: string; words: string; queries: string }>): void => {
    const { name, words, queries } = changed
    const topicOf = (topic: TopicDraft): TopicDraft =>
      topic.id !== id
        ? topic
        : {
            ...topic,
            ...(name !== undefined && { name }),
            sections: topic.sections.map((section) => ({
              ...section,
              ...(words !== undefined && { words }),
              ...(queries !== undefined && { queries })
            }))
          }
    setDraft((current) => ({
      ...current,
      criteria: { ...current.criteria, topics: current.criteria.topics.map(topicOf) }
    }))
  }
  const changeGroup = (key: string, words: string): void => {
    setDraft((current) => ({
      ...current,
      criteria: {
        ...current.criteria,
        groups: current.criteria.groups.map((group) => (group.key === key ? { ...group, words } : group))
      }
    }))
  }
  const errorOf = (field: string): string | undefined => (invalid.includes(field) ? t('fieldError') : undefined)
  const busy = starting || save.pending

  return (
    <form
      noValidate
      aria-label={t('title')}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setNotStarted(false)
        const { configuration, problems } = withQuick(bot.configuration, draft)
        const limit = Number(draft.itemLimit)
        const limitWrong = !Number.isInteger(limit) || limit < 1 || limit > MAX_ITEM_LIMIT
        setInvalid([...Object.keys(problems), ...(limitWrong ? ['itemLimit'] : [])])
        if (Object.keys(problems).length > 0 || limitWrong) return
        setStarting(true)
        save.save(configuration)
      }}
    >
      {quickTopicsOf(draft)
        // A topic with no parts holds its words and queries in its one section
        .flatMap((topic) => topic.sections.map((section) => ({ topic, section })))
        .map(({ topic, section }) => (
          <fieldset key={topic.id} className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">{t('topic')}</legend>
            <TextField
              name={`name-${topic.id}`}
              label={t('topicName')}
              value={topic.name}
              error={errorOf(`${topic.id}.name`)}
              onChange={(event) => {
                changeTopic(topic.id, { name: event.target.value })
              }}
            />
            <TextAreaField
              name={`queries-${topic.id}`}
              label={t('queries')}
              hint={t('onePerLine')}
              value={section.queries}
              error={errorOf(sectionField(topic.id, section.id, 'queries'))}
              onChange={(event) => {
                changeTopic(topic.id, { queries: event.target.value })
              }}
            />
            <TextAreaField
              name={`words-${topic.id}`}
              label={t('words')}
              hint={t('onePerLine')}
              value={section.words}
              error={errorOf(sectionField(topic.id, section.id, 'words'))}
              onChange={(event) => {
                changeTopic(topic.id, { words: event.target.value })
              }}
            />
          </fieldset>
        ))}
      {draft.criteria.groups.map(({ key, group, words }) => (
        <TextAreaField
          key={key}
          name={key}
          label={t('leftOut', { group })}
          hint={t('onePerLine')}
          value={words}
          error={errorOf(`${key}.words`)}
          onChange={(event) => {
            changeGroup(key, event.target.value)
          }}
        />
      ))}
      <SelectField
        name="language"
        label={t('language')}
        value={draft.language}
        onChange={(event) => {
          const language = event.target.value as BotLanguage
          setDraft((current) => ({ ...current, language }))
        }}
      >
        {Object.values(BOT_LANGUAGE).map((language) => (
          <option key={language} value={language}>
            {languages(language)}
          </option>
        ))}
      </SelectField>
      <TextField
        name="itemLimit"
        label={t('itemLimit')}
        hint={t('itemLimitHint', { limit: MAX_ITEM_LIMIT })}
        inputMode="numeric"
        value={draft.itemLimit}
        error={errorOf('itemLimit')}
        onChange={(event) => {
          const itemLimit = event.target.value
          setDraft((current) => ({ ...current, itemLimit }))
        }}
      />
      <Link href={`/app/bots/${bot.id}`} className={LINK}>
        {t('allSettings')}
      </Link>
      <p className="text-sm text-muted-foreground">{t('left', { left: mode.left, today: mode.leftToday })}</p>
      {canTestAgain(mode) ? (
        <Button type="submit" className="h-auto min-h-9 w-fit whitespace-normal" disabled={busy}>
          <PendingLabel pending={busy} label={t('retry')} pendingLabel={t('working')} />
        </Button>
      ) : (
        <p>{t('noRuns')}</p>
      )}
      {notStarted && <p role="alert">{t('notStarted')}</p>}
      <FormFailure failure={save.failure} />
    </form>
  )
}
