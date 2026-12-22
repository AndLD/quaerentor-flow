/** A chain of causes is cut here, so a cycle cannot hang the caller. */
const DEEPEST_CAUSE = 5
/** The name that the store's client gives to each of its errors. */
const STORE_ERROR = 'PrismaClient'
/** The store client's codes of a query that reached the store (`P2002` and the like): their messages say what was wrong with it. */
const QUERY_CODE = /^P[2-9]\d{3}$/
const ASKED = /`(prisma\.[\w$.]+)\(\)` invocation/
const URL_ADDRESS = /[a-z][a-z\d+.-]*:\/\/\S+/gi

interface Coded extends Error {
  readonly code?: unknown
  readonly errorCode?: unknown
  readonly errors?: unknown
  readonly meta?: { readonly driverAdapterError?: { readonly cause?: { readonly kind?: unknown } } }
}

/** The codes of an error, of the errors it gathers (one connection tried at several addresses) and of its causes. */
function codesOf(error: unknown, depth = 0): string[] {
  if (!(error instanceof Error) || depth > DEEPEST_CAUSE) return []
  const { code, errors, cause } = error as Coded
  const gathered = Array.isArray(errors) ? errors.flatMap((inner) => codesOf(inner, depth + 1)) : []
  const own = typeof code === 'string' ? [code] : []
  return [...new Set([...own, ...gathered, ...codesOf(cause, depth + 1)])]
}

/**
 * A store that could not be reached: the client's message is then empty, or names the store's address, so only the query and the codes are
 * told.
 */
function describeStoreError(error: Coded): string {
  const { code, errorCode, meta, message } = error
  const found = [code, errorCode].find((value): value is string => typeof value === 'string')
  if (found === undefined || QUERY_CODE.test(found)) {
    const told = message.trim().replace(URL_ADDRESS, '<address>') || error.name
    return found === undefined ? told : `${told} (${found})`
  }
  const asked = ASKED.exec(message)?.[1]
  const kind = meta?.driverAdapterError?.cause?.kind
  const why = [found, ...(typeof kind === 'string' ? [kind] : [])].join(', ')
  return `the store failed${asked === undefined ? '' : ` at ${asked}`} (${why})`
}

/**
 * What a failure is kept and told as, where only one line of text remains of it (the reason of a failed job, a command's answer): the message,
 * with the codes it does not name, and never an empty text or the store's address.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  if (error.name.startsWith(STORE_ERROR)) return describeStoreError(error)
  const message = error.message.trim()
  const codes = codesOf(error).filter((code) => !message.includes(code))
  const told = message || error.name
  return codes.length === 0 ? told : `${told} (${codes.join(', ')})`
}
