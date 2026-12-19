import { type SubmitEvent, useState } from 'react'
import type { z } from 'zod'
import { type Failure, failureOf, NETWORK_FAILURE } from './failure'

/** What a call of the API client gives back: the answer, or the error the API refused with. */
export interface ApiOutcome {
  readonly data?: unknown
  readonly error?: unknown
}

interface ApiFormOptions<Body, Outcome extends ApiOutcome> {
  /** The contract's schema of the body: the form checks by it before it sends anything. */
  readonly schema: z.ZodType<Body>
  readonly send: (body: Body) => Promise<Outcome>
  readonly onSuccess: (body: Body, answer: NonNullable<Outcome['data']>) => void | Promise<void>
  /** A refusal that the form answers in its own way; true when it did, and no error shows. */
  readonly onRefused?: (failure: Failure, body: Body) => boolean | Promise<boolean>
}

export interface ApiForm {
  readonly pending: boolean
  readonly failure: Failure | null
  /** The names of the fields whose value the schema refused. */
  readonly invalid: readonly string[]
  /** Checks and sends a body that the page made. */
  readonly run: (raw: unknown) => Promise<void>
  /** The handler of the form's submit, which reads the body of the request with `toBody`. */
  readonly submit: (toBody: (form: HTMLFormElement) => unknown) => (event: SubmitEvent<HTMLFormElement>) => void
}

/** The one way the account pages send a form: check, send, wait with the button off, and tell what the API refused. */
export function useApiForm<Body, Outcome extends ApiOutcome>({
  schema,
  send,
  onSuccess,
  onRefused
}: ApiFormOptions<Body, Outcome>): ApiForm {
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [invalid, setInvalid] = useState<readonly string[]>([])

  async function run(raw: unknown): Promise<void> {
    setFailure(null)
    const parsed = schema.safeParse(raw)
    setInvalid(parsed.success ? [] : [...new Set(parsed.error.issues.map(({ path }) => String(path[0])))])
    if (!parsed.success) return
    setPending(true)
    try {
      const outcome = await send(parsed.data)
      const { data } = outcome
      if (data !== undefined && data !== null) {
        await onSuccess(parsed.data, data)
        return
      }
      const refused = failureOf(outcome.error)
      if (!(await onRefused?.(refused, parsed.data))) setFailure(refused)
    } catch {
      setFailure(NETWORK_FAILURE)
    } finally {
      setPending(false)
    }
  }

  return {
    pending,
    failure,
    invalid,
    run,
    submit: (toBody) => (event) => {
      event.preventDefault()
      void run(toBody(event.currentTarget))
    }
  }
}
