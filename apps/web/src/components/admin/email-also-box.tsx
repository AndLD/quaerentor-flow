'use client'

import type { EmailSending } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'

/** What a form of a sending to every user holds of its email: the box, and the second confirmation that a large sending asks for. */
export interface EmailBox {
  readonly also: boolean
  readonly confirmed: boolean
}

/** The box at first: filled in from the switch of the emails to every user, and not yet confirmed. */
export const initialEmailBox = (sending: EmailSending | null): EmailBox => ({
  also: sending?.alsoByEmail ?? false,
  confirmed: false
})

/** Whether the emails of a sending are as many as those that are confirmed once more: more than the page's number, with the box ticked. */
export const needsEmailConfirmation = (sending: EmailSending | null, box: EmailBox): boolean =>
  sending !== null && box.also && sending.reach > sending.confirmAbove

/** Whether the form may be sent: the box is not ticked for a large sending, or its confirmation is. */
export const emailBoxReady = (sending: EmailSending | null, box: EmailBox): boolean =>
  !needsEmailConfirmation(sending, box) || box.confirmed

/** The box that goes in the body of the request: always what the form shows, so that the sending never differs from what the admin saw; none when the page could not say. */
export const emailBoxBody = (sending: EmailSending | null, box: EmailBox): { alsoByEmail?: boolean } =>
  sending === null ? {} : { alsoByEmail: box.also }

/**
 * The box "Also by email" of the forms of the maintenance, of a legal version and of the notice to every user (I-253): filled in from the switch of the
 * emails to every user, with the people it would reach and the emails of the month beside it. A large sending is confirmed once more.
 */
export function EmailAlsoBox({
  sending,
  box,
  disabled,
  onChange
}: {
  sending: EmailSending | null
  box: EmailBox
  disabled?: boolean
  onChange: (box: EmailBox) => void
}): JSX.Element | null {
  const t = useTranslations('AdminEmailAlso')
  const alsoId = useId()
  const confirmId = useId()
  if (sending === null) return null
  return (
    <fieldset className="grid gap-2 rounded-md border p-3" data-testid="email-also-box">
      <legend className="px-1 text-sm font-medium">{t('legend')}</legend>
      <div className="flex items-start gap-2 text-sm">
        <Checkbox
          id={alsoId}
          checked={box.also}
          disabled={disabled}
          onCheckedChange={(state) => {
            onChange({ also: state === true, confirmed: false })
          }}
        />
        <label htmlFor={alsoId} className="pt-0.5">
          {t('label')}
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {sending.emailsSent
          ? t('facts', { reach: sending.reach, sent: sending.sentThisMonth, provider: sending.provider })
          : t('notSent')}
      </p>
      <p className="text-xs text-muted-foreground">{box.also ? t('goes') : t('stays')}</p>
      {needsEmailConfirmation(sending, box) && (
        <div className="flex items-start gap-2 text-sm font-medium">
          <Checkbox
            id={confirmId}
            checked={box.confirmed}
            disabled={disabled}
            onCheckedChange={(state) => {
              onChange({ ...box, confirmed: state === true })
            }}
          />
          <label htmlFor={confirmId} className="pt-0.5">
            {t('confirm', { count: sending.reach })}
          </label>
        </div>
      )}
    </fieldset>
  )
}
