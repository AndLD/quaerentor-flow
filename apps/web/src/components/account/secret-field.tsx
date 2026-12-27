import type { ComponentProps, JSX } from 'react'
import { TextField } from './text-field'

type SecretFieldProps = Omit<ComponentProps<typeof TextField>, 'type' | 'autoComplete'>

/**
 * What every field that holds a secret which is no password of the account carries (I-224): a token of a channel, a key, the name and
 * the value of a bot's secret. Chrome ignores `autocomplete="off"` on what looks like a sign-in (a text field followed by a password one) and
 * fills in the email and the password saved for the website, so the value is marked `new-password`, the token that both the Chromium and the
 * MDN documents give to a field that is no existing credential, and the three common password managers get the attribute that each documents
 * for leaving a field alone. No decoy field: a screen reader and a password manager stumble over it. The real password fields of the account
 * do not use this and keep the help of the password manager.
 */
const NOT_A_SIGN_IN = {
  autoCapitalize: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': true,
  'data-form-type': 'other'
} as const

/** The value of a secret: hidden while it is typed, never filled in and never offered for saving as a sign-in. */
export function SecretField(props: SecretFieldProps): JSX.Element {
  return <TextField {...props} type="password" autoComplete="new-password" {...NOT_A_SIGN_IN} />
}

/** The name that goes with a secret's value (the text field before it is what makes a sign-in to Chrome). */
export function SecretNameField(props: SecretFieldProps): JSX.Element {
  return <TextField {...props} type="text" autoComplete="off" {...NOT_A_SIGN_IN} />
}
