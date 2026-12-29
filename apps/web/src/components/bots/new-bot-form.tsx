'use client'

import { API_ERROR_CODE, type Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { blockedSitesOf, offersLeaveOutRussia, useFromUkraine } from '@/lib/bots/leave-out-russia'
import { botLanguageOf, newBotOf } from '@/lib/bots/new-bot'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { BlockedSitesDetails } from './blocked-sites-details'
import { LanguageHint, useLanguageCaution } from './language-caution'
import { LeaveOutRussiaField } from './leave-out-russia-field'
import { BY_HAND_ID } from './idea/idea-allowance-note'
import { LimitNotice } from './limit-notice'

const NAME_MAX = 100
const TOPIC_MAX = 100

const newBotFormSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX),
  topic: z.string().trim().min(1).max(TOPIC_MAX),
  blocked: z
    .string()
    .default('')
    .refine((text) => 'sites' in blockedSitesOf(text))
})

/** A topic to start from: what it fills the two fields with. */
export interface TopicExample {
  readonly id: string
  readonly label: string
  readonly name: string
  readonly topic: string
}

interface NewBotFormProps {
  language: string
  /** The time zone of the user's account, which with the browser's tells whether the user is from Ukraine. */
  timeZone: string
  botLimit: Limit
  /** Topics the user may start from, under their label (the onboarding, task 12.10). */
  examples?: readonly TopicExample[]
  examplesLabel?: string
  /** Where to go with the new bot; its own page when nothing else is asked. */
  onCreated?: (botId: string) => void
}

/** The form of a new bot: a name and what it follows; the rest is the default setup, which the bot's own pages change. */
export function NewBotForm({
  language,
  timeZone,
  botLimit,
  examples = [],
  examplesLabel,
  onCreated
}: NewBotFormProps): JSX.Element {
  const t = useTranslations('Bots')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [limited, setLimited] = useState(false)
  const [example, setExample] = useState<TopicExample>()
  // The topic is the name that the posts show
  const [topic, setTopic] = useState('')
  const postLanguage = botLanguageOf(language)
  const cautionOf = useLanguageCaution(postLanguage)
  const offersRussia = offersLeaveOutRussia(postLanguage, useFromUkraine(timeZone))
  const [leaveOutRussia, setLeaveOutRussia] = useState(false)
  const [blocked, setBlocked] = useState('')
  const blockedRead = blockedSitesOf(blocked)

  const form = useApiForm({
    schema: newBotFormSchema,
    send: (body) =>
      api.POST('/bots', {
        body: newBotOf(body, language, {
          leaveOutRussia: offersRussia && leaveOutRussia,
          blocked: 'sites' in blockedRead ? blockedRead.sites : []
        })
      }),
    onSuccess: (_body, bot) => {
      if (onCreated === undefined) router.push(`/app/bots/${bot.id}`)
      else onCreated(bot.id)
    },
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.BotLimit) return false
      setLimited(true)
      return true
    }
  })

  return (
    <SettingsCard id={BY_HAND_ID} title={t('new.title')} lead={t('new.lead')}>
      <form
        noValidate
        onSubmit={(event) => {
          setLimited(false)
          form.submit(valuesOf)(event)
        }}
        className="grid gap-4"
      >
        {examples.length > 0 && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">{examplesLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {examples.map((each) => (
                <Button
                  key={each.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={example?.id === each.id}
                  className="aria-pressed:border-primary-accent aria-pressed:bg-accent"
                  onClick={() => {
                    setExample(each)
                    setTopic(each.topic)
                  }}
                >
                  {each.label}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        <TextField
          key={`name-${example?.id ?? ''}`}
          defaultValue={example?.name}
          name="name"
          label={t('new.name')}
          maxLength={NAME_MAX}
          error={form.invalid.includes('name') ? t('nameError') : undefined}
        />
        <TextField
          key={`topic-${example?.id ?? ''}`}
          defaultValue={example?.topic}
          name="topic"
          label={t('new.topic')}
          hint={t('new.topicHint')}
          maxLength={TOPIC_MAX}
          error={form.invalid.includes('topic') ? t('topicError') : undefined}
          caution={cautionOf(topic)}
          onChange={(event) => {
            setTopic(event.target.value)
          }}
        />
        <LanguageHint language={postLanguage} />
        {offersRussia && <LeaveOutRussiaField checked={leaveOutRussia} onChange={setLeaveOutRussia} />}
        <BlockedSitesDetails
          value={blocked}
          error={
            form.invalid.includes('blocked') && 'badLine' in blockedRead
              ? t('criteria.problem.domain', { line: blockedRead.badLine })
              : undefined
          }
          onChange={setBlocked}
        />
        <SubmitButton pending={form.pending} label={t('new.create')} pendingLabel={t('new.creating')} />
        {limited && <LimitNotice limit={botLimit} />}
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
