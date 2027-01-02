'use client'

import { contactSalesSchema, MOST_SALES_MESSAGE, MOST_SALES_NAME } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { DescribedField } from '@/components/account/described-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Textarea } from '@/components/ui/textarea'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/**
 * The form of the card "Contact sales" (task 17.10): a name, an email and what the visitor needs. It is open to visitors, so the fields are cut to the
 * length the API takes, and it says nothing more than that the request was sent: what was written is kept only to answer it.
 */
export function ContactSalesForm(): JSX.Element {
  const t = useTranslations('Plans.contactForm')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
  const form = useApiForm({
    schema: contactSalesSchema,
    send: (body) => api.POST('/plans/contact', { body }),
    onSuccess: () => {
      setSent(true)
      setName('')
      setEmail('')
      setMessage('')
    }
  })
  if (sent) {
    return (
      <p role="status" data-selectable className="text-sm">
        {t('sent')}
      </p>
    )
  }
  return (
    <form
      noValidate
      aria-label={t('form')}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ name, email, message })
      }}
    >
      <TextField
        name="contact-name"
        label={t('name')}
        autoComplete="name"
        maxLength={MOST_SALES_NAME}
        value={name}
        error={form.invalid.includes('name') ? t('nameError', { max: MOST_SALES_NAME }) : undefined}
        onChange={(event) => {
          setName(event.target.value)
        }}
      />
      <TextField
        name="contact-email"
        type="email"
        label={t('email')}
        autoComplete="email"
        value={email}
        error={form.invalid.includes('email') ? t('emailError') : undefined}
        onChange={(event) => {
          setEmail(event.target.value)
        }}
      />
      <DescribedField
        label={t('message')}
        hint={t('hint', { max: MOST_SALES_MESSAGE })}
        error={form.invalid.includes('message') ? t('messageError', { max: MOST_SALES_MESSAGE }) : undefined}
        control={(control) => (
          <Textarea
            {...control}
            name="contact-message"
            rows={4}
            maxLength={MOST_SALES_MESSAGE}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value)
            }}
          />
        )}
      />
      <SubmitButton pending={form.pending} label={t('send')} pendingLabel={t('sending')} />
      <FormFailure failure={form.failure} />
    </form>
  )
}
