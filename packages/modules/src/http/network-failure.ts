/** How deep the causes of a failed `fetch` are looked into for the code of its network error. */
const CAUSE_DEPTH = 3
/** A code of a network error, as `ECONNRESET` or `UND_ERR_SOCKET`: nothing else of an error may be told, as its text can hold the address. */
const NETWORK_CODE = /^[A-Z][A-Z0-9_]+$/
/** The name of an error class, as `SocketError` or `TimeoutError`. */
const ERROR_NAME = /^[A-Za-z]+$/

interface Failure {
  readonly name?: unknown
  readonly code?: unknown
  readonly cause?: unknown
}

/** The code of the network error under a failed `fetch`, if it names one. */
export function networkCodeOf(error: unknown): string | undefined {
  let current = error
  for (let depth = 0; depth < CAUSE_DEPTH && typeof current === 'object' && current !== null; depth += 1) {
    const { code, cause } = current as Failure
    if (typeof code === 'string' && NETWORK_CODE.test(code)) return code
    current = cause
  }
  return undefined
}

/**
 * What a failed `fetch` can be told by, with no part of its text, which can hold the address, and so the token: the name and the code of the
 * error under it (`SocketError UND_ERR_SOCKET`; just the code where the error is a plain `Error`), or the name of the error alone for one without a code (`TimeoutError`).
 */
export function networkFailureOf(error: unknown): string {
  let current = error
  let first: string | undefined
  for (let depth = 0; depth < CAUSE_DEPTH && typeof current === 'object' && current !== null; depth += 1) {
    const { name, code, cause } = current as Failure
    const named = typeof name === 'string' && ERROR_NAME.test(name) ? name : undefined
    first ??= named
    if (typeof code === 'string' && NETWORK_CODE.test(code))
      return named === undefined || named === 'Error' ? code : `${named} ${code}`
    current = cause
  }
  return first ?? 'unknown'
}
