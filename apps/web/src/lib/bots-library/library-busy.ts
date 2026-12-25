/** The API turned a visitor away because their address asked for the pages of the bots library too often (I-198). */
export class LibraryBusyError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('The API asked the visitor to wait: too many requests from their address')
    this.name = 'LibraryBusyError'
  }
}

const DEFAULT_WAIT_SECONDS = 30
const LONGEST_WAIT_SECONDS = 300

/** The error for an answer of 429, with the seconds that its `Retry-After` names; nothing for any other answer. */
export function busyOf(response: Response): LibraryBusyError | undefined {
  if (response.status !== 429) return undefined
  const asked = Number(response.headers.get('retry-after'))
  const seconds = Number.isInteger(asked) && asked > 0 ? Math.min(asked, LONGEST_WAIT_SECONDS) : DEFAULT_WAIT_SECONDS
  return new LibraryBusyError(seconds)
}
