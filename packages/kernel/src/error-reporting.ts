import { secretCleaner } from './secrets.js'

// The port of error reporting (record 0010) and what every adapter of it shares. This file has no Node.js import, so the website's browser code
// may take it by its own subpath (`@quaerentor/kernel/error-reporting`).

/** The parts of the service that report, as the reports name them. */
export const REPORT_PART = {
  Api: 'api',
  Runner: 'runner',
  Web: 'web',
  WebBrowser: 'web-browser'
} as const
export type ReportPart = (typeof REPORT_PART)[keyof typeof REPORT_PART]

/** Where in a part an error was caught, and nothing more of it: no address, no id of a person. */
export const REPORT_PLACE = {
  Request: 'request',
  Job: 'job',
  Process: 'process',
  Page: 'page'
} as const
export type ReportPlace = (typeof REPORT_PLACE)[keyof typeof REPORT_PLACE]

/**
 * How the service reports an error of its code (record 0010's port): to Sentry's EU region where its address is set, nowhere else. Only errors are
 * reported: no traces, no logs, no replays, no profiles. What is sent is the error's type, its cleaned message and stack, the correlation id of the
 * work it broke, the version and the part; never a person's data.
 */
export interface ErrorReporter {
  /** Reports an error that nothing expected, and gives back the reporter's id of the event, or null where nothing was reported. Never throws. */
  report(error: unknown, place: ReportPlace): string | null
  /** Waits for what was reported to be sent, up to `timeoutMs`; a process that ends calls it first. Never throws. */
  flush(timeoutMs?: number): Promise<void>
}

/** The reporter of a deployment with no address set: it reports nowhere. */
export const NO_ERROR_REPORTER: ErrorReporter = {
  report: () => null,
  flush: () => Promise.resolve()
}

/** How long a process that ends waits for its last reports to be sent. */
export const REPORT_FLUSH_MS = 2000

/**
 * What Sentry's SDK (v11, its option `dataCollection`) is told to collect beyond the error itself: nothing. Each category is named, because the default
 * of v11 collects all of them, and a category that a later version adds is then the only one to check.
 */
export const NO_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [] as [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  hostName: false,
  stackFrameVariables: false,
  frameContextLines: 0
} as const

/** The only hosts that Sentry's EU region takes events at. */
const EU_INGEST_SUFFIX = '.ingest.de.sentry.io'

/** Whether a value is the address of a project in Sentry's EU region: `https://<public key>@<host>.ingest.de.sentry.io/<project id>`, and nothing else. */
export function isEuSentryDsn(value: string): boolean {
  let address: URL
  try {
    address = new URL(value)
  } catch {
    return false
  }
  return (
    address.protocol === 'https:' &&
    /^[A-Za-z0-9]{8,64}$/.test(address.username) &&
    address.password === '' &&
    address.port === '' &&
    address.hostname.endsWith(EU_INGEST_SUFFIX) &&
    address.hostname.length > EU_INGEST_SUFFIX.length + 1 &&
    /^\/\d{1,20}$/.test(address.pathname) &&
    address.search === '' &&
    address.hash === ''
  )
}

/** The origin that a DSN sends its events to: the only address the browser may reach for the reports. */
export function dsnOrigin(dsn: string): string {
  return new URL(dsn).origin
}

/** No text of a report is longer than this, so a message that holds a page of somebody's text is cut. */
const MESSAGE_LIMIT = 300
const CUT = '…'

const EMAIL_ADDRESS = /[^\s@<>"'()[\]{},;:]+@[^\s@<>"'()[\]{},;:]+\.[A-Za-z]{2,}/g
const URL_ADDRESS = /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>)\]}]+/gi
const IPV4_ADDRESS = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
const IPV6_ADDRESS = /\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi
/** A header that carries a credential, with the rest of its line. */
const CREDENTIAL_HEADER =
  /\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-goog-api-key)\b\s*[:=]\s*[^\n]*/gi
const BEARER = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi
/** A name that says a value is a secret, with the value after `=` or `:`. */
const NAMED_SECRET =
  /\b(token|api[_-]?key|access[_-]?key|secret|password|passwd|session|sid|signature|sig)(["']?\s*[=:]\s*["']?)[^\s"',;&]+/gi
/** A path segment that looks like a token or an id: long, and only the characters of one. */
const TOKEN_SEGMENT = /^[A-Za-z0-9_-]{20,}$/
const REDACTED_TEXT = '[redacted]'
/** The folder of a user's home in a path of a stack: the user's name in it is nobody's business. */
const HOME_FOLDER = /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^/\\\s)]+/g

const cleanSecrets = secretCleaner()

/** An address with no user, password, query or fragment, and with the long token-like segments of its path replaced. */
function cleanAddress(found: string): string {
  try {
    const address = new URL(found)
    const path = address.pathname
      .split('/')
      .map((segment) => (TOKEN_SEGMENT.test(segment) ? REDACTED_TEXT : segment))
      .join('/')
    return `${address.protocol}//${address.host}${path}`
  } catch {
    return '[address]'
  }
}

/**
 * A text that may leave the service in a report: what has the form of a key, a token or a password, an email, a network address or a credential of a
 * header is replaced, an address loses its query and its user, and the text is cut. Best effort on what the form can tell; the report never
 * carries a request, a body or a user, so a message is the only place left for a value to hide.
 */
export function cleanedForReport(text: string): string {
  const cleaned = cleanSecrets(text)
    .replace(CREDENTIAL_HEADER, (_, name: string) => `${name}: ${REDACTED_TEXT}`)
    .replace(/\s*\n\s*/g, ' | ')
    .replace(BEARER, (_, scheme: string) => `${scheme} ${REDACTED_TEXT}`)
    .replace(URL_ADDRESS, cleanAddress)
    .replace(EMAIL_ADDRESS, '[email]')
    .replace(IPV4_ADDRESS, '[address]')
    .replace(IPV6_ADDRESS, '[address]')
    .replace(NAMED_SECRET, (_, name: string, joint: string) => `${name}${joint}${REDACTED_TEXT}`)
  return cleaned.length > MESSAGE_LIMIT ? `${cleaned.slice(0, MESSAGE_LIMIT)}${CUT}` : cleaned
}

/** A chain of causes is cut here, so a cycle cannot hang the reporter. */
const DEEPEST_CAUSE = 3
const STACK_LINES = 60

/** A place in code (a file or a line of a stack): its secrets and the query of its address are cleaned; an `@` in it is a package's scope, not an email. */
function cleanedLocation(text: string): string {
  return cleanSecrets(text.slice(0, 500)).replace(HOME_FOLDER, '~').replace(URL_ADDRESS, cleanAddress)
}

/**
 * What a report keeps of an error: its type, its cleaned message and stack, and its causes. An error that is not an `Error` has no type and no
 * stack, and only its text is kept. The result is a new `Error`, so no property that a library hung on the original (a request, a body, a key)
 * can follow it.
 */
export function errorForReport(error: unknown, depth = 0): Error {
  if (!(error instanceof Error)) return new Error(cleanedForReport(String(error)))
  const kept = new Error(cleanedForReport(error.message))
  kept.name = cleanedForReport(error.name).slice(0, 80) || 'Error'
  const frames = (error.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line) || /^[^\s].*@.*:\d+:\d+$/.test(line))
    .slice(0, STACK_LINES)
    .map(cleanedLocation)
  kept.stack = [`${kept.name}: ${kept.message}`, ...frames].join('\n')
  if (error.cause !== undefined && depth < DEEPEST_CAUSE) kept.cause = errorForReport(error.cause, depth + 1)
  return kept
}

/** The part of a Sentry event that the reports keep; a structure of our own, so that no SDK's type is needed here. */
export interface ReportFrame {
  filename?: string | undefined
  function?: string | undefined
  module?: string | undefined
  lineno?: number | undefined
  colno?: number | undefined
  in_app?: boolean | undefined
}

export interface ReportException {
  type?: string | undefined
  value?: string | undefined
  stacktrace?: { frames?: ReportFrame[] | undefined } | undefined
}

export interface ReportEvent {
  event_id?: string | undefined
  timestamp?: number | undefined
  platform?: string | undefined
  level?: string | undefined
  release?: string | undefined
  environment?: string | undefined
  sdk?: unknown
  exception?: { values?: ReportException[] | undefined } | undefined
  tags?: Record<string, unknown> | undefined
}

/** The tags a report carries: the correlation id, the part and the place, all of them text the service made itself. */
export const REPORT_TAG = { CorrelationId: 'correlation_id', Part: 'part', Place: 'place' } as const

const KEPT_TAGS: readonly string[] = Object.values(REPORT_TAG)

function reducedFrame(frame: ReportFrame): ReportFrame {
  return {
    ...(frame.filename !== undefined && { filename: cleanedLocation(frame.filename) }),
    ...(frame.function !== undefined && { function: frame.function.slice(0, 200) }),
    ...(frame.module !== undefined && { module: frame.module.slice(0, 200) }),
    ...(frame.lineno !== undefined && { lineno: frame.lineno }),
    ...(frame.colno !== undefined && { colno: frame.colno }),
    ...(frame.in_app !== undefined && { in_app: frame.in_app })
  }
}

/**
 * A new event that holds only what the reports are allowed to send, built from the event the SDK made and never by taking parts away from it: a
 * field that a later version of the SDK adds (a request, a user, a breadcrumb, a host, a context, a variable of a frame) is not in it.
 */
export function reducedEvent<Event extends ReportEvent>(event: Event): Event {
  const tags = Object.fromEntries(
    Object.entries(event.tags ?? {}).filter(([name, value]) => KEPT_TAGS.includes(name) && typeof value === 'string')
  )
  const values = event.exception?.values?.map((exception) => ({
    ...(exception.type !== undefined && { type: cleanedForReport(exception.type).slice(0, 80) }),
    ...(exception.value !== undefined && { value: cleanedForReport(exception.value) }),
    ...(exception.stacktrace?.frames !== undefined && {
      stacktrace: { frames: exception.stacktrace.frames.slice(-60).map(reducedFrame) }
    })
  }))
  return {
    ...(event.event_id !== undefined && { event_id: event.event_id }),
    ...(event.timestamp !== undefined && { timestamp: event.timestamp }),
    ...(event.platform !== undefined && { platform: event.platform }),
    ...(event.level !== undefined && { level: event.level }),
    ...(event.release !== undefined && { release: event.release }),
    ...(event.environment !== undefined && { environment: event.environment }),
    ...(event.sdk !== undefined && { sdk: event.sdk }),
    ...(values !== undefined && { exception: { values } }),
    tags
  } as Event
}

/** Whether an event has a frame of a script that the given origin serves: the browser reports only errors of the service's own pages. */
export function isOfOrigin(event: ReportEvent, origin: string): boolean {
  const frames = event.exception?.values?.flatMap((exception) => exception.stacktrace?.frames ?? []) ?? []
  return frames.some((frame) => frame.filename?.startsWith(`${origin}/`) === true)
}
