/** What the log keeps of an error: no other property of it, because a library may hang a request and its secrets there. */
export interface SerializedError {
  readonly type: string
  readonly message: string
  readonly stack?: string | undefined
  readonly code?: string | number | undefined
  readonly cause?: SerializedError | undefined
}

/** A chain of causes is cut here, so a cycle cannot hang the logger. */
const DEEPEST_CAUSE = 5

export function serializeError(error: unknown, depth = 0): SerializedError {
  if (!(error instanceof Error)) return { type: typeof error, message: String(error) }
  const { code } = error as Error & { code?: unknown }
  return {
    type: error.constructor.name,
    message: error.message,
    stack: error.stack,
    code: typeof code === 'string' || typeof code === 'number' ? code : undefined,
    cause: error.cause === undefined || depth === DEEPEST_CAUSE ? undefined : serializeError(error.cause, depth + 1)
  }
}
