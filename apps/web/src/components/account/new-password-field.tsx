'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { TextField } from './text-field'

/**
 * The field of a password that someone chooses, at the sign-up and at the reset. It can show what was typed: a single masked field gives no
 * way to see a slip of the keys, and a person who made one sees a password that "does not work" at their first sign-in (I-183).
 */
export function NewPasswordField({ invalid }: { invalid: boolean }): JSX.Element {
  const fields = useTranslations('Fields')
  const [shown, setShown] = useState(false)
  return (
    <TextField
      name="password"
      type={shown ? 'text' : 'password'}
      autoComplete="new-password"
      autoCapitalize="none"
      spellCheck={false}
      label={fields('newPassword.label')}
      hint={fields('newPassword.hint')}
      error={invalid ? fields('newPassword.error') : undefined}
      action={
        <Button
          type="button"
          variant="outline"
          aria-pressed={shown}
          onClick={() => {
            setShown(!shown)
          }}
        >
          {fields(shown ? 'newPassword.hide' : 'newPassword.show')}
        </Button>
      }
    />
  )
}
