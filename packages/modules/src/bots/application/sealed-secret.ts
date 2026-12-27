/**
 * What a record of a secret of a bot's data requests seals (task 22.2): the value and the origins it was given for, so that the origins cannot be changed apart
 * from the value, and only the runner, which opens a record, can read either.
 *
 * A record of a secret kept before 22.2 seals the value alone. A value is one line of printable ASCII, so a control character begins a text that is not a bare
 * value, and no value can be mistaken for the form below.
 */
export interface SealedSecret {
  readonly value: string
  /** The origins the secret may be sent to; none for a secret not yet bound to any (a record of the older form). */
  readonly origins: readonly string[] | null
}

/** Begins the sealed text of the form with origins. */
const MARK = '\u0001'

/** The text to seal for a value and the origins it is given for. */
export const sealedTextOf = (value: string, origins: readonly string[]): string =>
  `${MARK}${JSON.stringify({ value, origins })}`

/** What a sealed text holds: the form with origins, or the older one, which holds the value alone. A text of neither form holds nothing. */
export function readSealedText(text: string): SealedSecret | null {
  if (!text.startsWith(MARK)) return { value: text, origins: null }
  try {
    const parsed = JSON.parse(text.slice(MARK.length)) as unknown
    if (typeof parsed !== 'object' || parsed === null) return null
    const { value, origins } = parsed as { value?: unknown; origins?: unknown }
    if (typeof value !== 'string' || !Array.isArray(origins) || !origins.every((origin) => typeof origin === 'string'))
      return null
    return { value, origins: origins as string[] }
  } catch {
    return null
  }
}

/** Whether a secret may be sent to an origin: only one that it was given for. */
export const allowsOrigin = (secret: SealedSecret, origin: string): boolean =>
  secret.origins !== null && secret.origins.includes(origin)
