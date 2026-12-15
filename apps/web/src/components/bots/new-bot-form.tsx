'use client'

import { API_ERROR_CODE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { newBotOf } from '@/lib/bots/new-bot'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { LimitNotice } from './limit-notice'

const NAME_MAX = 100
const TOPIC_MAX = 100

const newBotFormSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX),
  topic: z.string().trim().min(1).max(TOPIC_MAX)
})

/** The form of a new bot: a name and what it follows; the rest is the default setup, which the bot's own pages change. */
export function NewBotForm({ language, botLimit }: { language: string; botLimit: number }): JSX.Element {
  const t = useTranslations('Bots')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [limited, setLimited] = useState(false)

  const form = useApiForm({
    schema: newBotFormSchema,
    send: (body) => api.POST('/bots', { body: newBotOf(body, language) }),
    onSuccess: (_body, bot) => {
      router.push(`/app/bots/${bot.id}`)
    },
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.BotLimit) return false
      setLimited(true)
      return true
    }
  })

  return (
    <SettingsCard title={t('new.title')} lead={t('new.lead')}>
      <form
        noValidate
        onSubmit={(event) => {
          setLimited(false)
          form.submit(valuesOf)(event)
        }}
        className="grid gap-4"
      >
        <TextField
          name="name"
          label={t('new.name')}
          maxLength={NAME_MAX}
          error={form.invalid.includes('name') ? t('nameError') : undefined}
        />
        <TextField
          name="topic"
          label={t('new.topic')}
          hint={t('new.topicHint')}
          maxLength={TOPIC_MAX}
          error={form.invalid.includes('topic') ? t('topicError') : undefined}
        />
        <SubmitButton pending={form.pending} label={t('new.create')} pendingLabel={t('new.creating')} />
        {limited && <LimitNotice limit={botLimit} />}
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
