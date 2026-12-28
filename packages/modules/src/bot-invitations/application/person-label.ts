import { maskEmail } from './mask-email.js'

/** What a person is called to someone else in a bot's sharing: the name, else the address masked, and never the address itself. */
export const labelOf = ({ name, email }: { readonly name: string | null; readonly email: string | null }): string =>
  name !== null && name.trim() !== '' ? name : email === null ? '?' : maskEmail(email)
