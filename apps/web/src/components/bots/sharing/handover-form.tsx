'use client'

import { handBotOverSchema, type Invited } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { CopyLink } from './copy-link'

/**
 * The offer of the bot itself to another person (task 22.6): what goes with the bot and what does not, said before anything is sent; the address of the new
 * owner; and what the owner stays as. It is made and answered as an invitation is, and says that no email goes out where none does.
 */
export function HandoverForm({
  botId,
  emailGoesOut,
  onOffered
}: {
  botId: string
  emailGoesOut: boolean
  onOffered: () => Promise<void>
}): JSX.Element {
  const t = useTranslations('Sharing.window.handover')
  const [api] = useState(() => createApiClient())
  const [made, setMade] = useState<{ readonly email: string; readonly link: string; readonly goesOut: boolean } | null>(
    null
  )
  const [formKey, setFormKey] = useState(0)

  const form = useApiForm({
    schema: handBotOverSchema,
    send: (body) => api.POST('/bots/{botId}/handover', { params: { path: { botId } }, body }),
    onSuccess: async (body, answer: Invited) => {
      setMade({ email: body.email, link: answer.link, goesOut: answer.emailGoesOut })
      setFormKey((key) => key + 1)
      await onOffered()
    }
  })

  return (
    <section aria-labelledby="share-handover" className="grid gap-3">
      <h3 id="share-handover" className="text-sm font-medium">
        {t('title')}
      </h3>
      <p className="text-sm">{t('lead')}</p>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        <li>{t('goes')}</li>
        <li>{t('stays')}</li>
        <li>{t('rules')}</li>
      </ul>
      <p role="note" className="text-sm" data-testid="handover-email-notice">
        {emailGoesOut ? t('emailGoesOut') : t('noEmail')}
      </p>
      <form key={formKey} noValidate onSubmit={form.submit(valuesOf)} className="grid gap-3">
        <TextField
          name="email"
          type="email"
          autoComplete="off"
          label={t('email')}
          error={form.invalid.includes('email') ? t('emailError') : undefined}
        />
        <SelectField name="keeps" label={t('keeps')} defaultValue="none">
          <option value="none">{t('keepsNone')}</option>
          <option value="viewer">{t('keepsViewer')}</option>
          <option value="editor">{t('keepsEditor')}</option>
          <option value="manager">{t('keepsManager')}</option>
        </SelectField>
        <div>
          <SubmitButton pending={form.pending} label={t('send')} pendingLabel={t('sending')} />
        </div>
        <FormFailure failure={form.failure} />
      </form>
      {made !== null && (
        <div role="status" className="grid gap-2 text-sm" data-testid="handover-made">
          <p data-selectable>
            {made.goesOut ? t('madeWithEmail', { email: made.email }) : t('madeNoEmail', { email: made.email })}
          </p>
          <CopyLink link={made.link} />
        </div>
      )}
    </section>
  )
}
