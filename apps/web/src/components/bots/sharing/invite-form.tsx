'use client'

import { type Invited, inviteGuestSchema } from '@quaerentor/contracts'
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
 * The invitation of a person: an email and an access. While the service sends no email the form says so before the owner invites, and after it asks them to
 * send the link themselves; it says that an email goes out only where one does. The words are the same for every address (task 22.4).
 */
export function InviteForm({
  botId,
  emailGoesOut,
  onInvited
}: {
  botId: string
  emailGoesOut: boolean
  onInvited: () => Promise<void>
}): JSX.Element {
  const t = useTranslations('Sharing.window.invite')
  const [api] = useState(() => createApiClient())
  const [made, setMade] = useState<{ readonly email: string; readonly link: string; readonly goesOut: boolean } | null>(
    null
  )
  const [formKey, setFormKey] = useState(0)

  const form = useApiForm({
    schema: inviteGuestSchema,
    send: (body) => api.POST('/bots/{botId}/invitations', { params: { path: { botId } }, body }),
    onSuccess: async (body, answer: Invited) => {
      setMade({ email: body.email, link: answer.link, goesOut: answer.emailGoesOut })
      setFormKey((key) => key + 1)
      await onInvited()
    }
  })

  return (
    <section aria-labelledby="share-invite" className="grid gap-3">
      <h3 id="share-invite" className="text-sm font-medium">
        {t('title')}
      </h3>
      <p role="note" className="text-sm" data-testid="email-notice">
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
        <SelectField name="access" label={t('access')} defaultValue="viewer">
          <option value="viewer">{t('viewer')}</option>
          <option value="editor">{t('editor')}</option>
          <option value="manager">{t('manager')}</option>
        </SelectField>
        <div>
          <SubmitButton pending={form.pending} label={t('send')} pendingLabel={t('sending')} />
        </div>
        <FormFailure failure={form.failure} />
      </form>
      {made !== null && (
        <div role="status" className="grid gap-2 text-sm" data-testid="invited">
          <p data-selectable>
            {made.goesOut ? t('madeWithEmail', { email: made.email }) : t('madeNoEmail', { email: made.email })}
          </p>
          <CopyLink link={made.link} />
        </div>
      )}
    </section>
  )
}
