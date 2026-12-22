import { API_KEY_STATE } from '@quaerentor/contracts'
import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { z } from 'zod'

import type { KeyFinding } from '../../../accounts/index.js'
import { LanguageModelAnswerRefused } from '../../application/language-model-answer-refused.js'
import { LanguageModelContentBlocked } from '../../application/language-model-content-blocked.js'
import { LanguageModelFailed } from '../../application/language-model-failed.js'
import { LanguageModelUnavailable } from '../../application/language-model-unavailable.js'
import type { LanguageModel, StructuredRequest } from '../../application/language-model.js'
import { STRUCTURED_ANSWER_INSTRUCTION } from '../../application/prompts.js'
import { HttpStatus, isTransientStatus } from '../../../http/index.js'
import { RetryableFailure, retryWithBackoff, wait } from '../../../http/index.js'

/** Tries of one request that fails transiently; the waits between them add up to 75 s, long enough for an overload of the model to pass (I-6). */
const MAX_TRIES_OF_REQUEST = 5
const MAX_TRIES_OF_ANSWER = 2
const NAMED_ISSUES = 3
const ISSUES_LENGTH = 500
const FIRST_BACKOFF_MS = 5000
const REQUEST_TIMEOUT_MS = 60_000
/** How much of the message of an error answer goes into the failure, and from there into the run's error and the log (I-14). */
const ERROR_MESSAGE_LENGTH = 500

export interface GeminiLanguageModelOptions {
  readonly apiKey: string
  /** The address of the Gemini API, with no trailing slash. */
  readonly apiUrl: string
  /** The model name, from the configuration. */
  readonly model: string
  /** Waits between two tries of a request that failed transiently; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
  readonly firstBackoffMs?: number
  readonly requestTimeoutMs?: number
  /** The tries of one request that fails transiently; 5 unless given (I-27). */
  readonly maxTries?: number
  /** Told why an answer could not be used, each time (I-29). */
  readonly onRefusedAnswer?: (reason: string) => void
  /** Told of every request once its tries end, answered or not (I-35). */
  readonly onRequestEnded?: (report: GeminiRequestReport) => void
  /** Told what a request finds of the key: that it works, that Gemini refuses it, or that its quota is used up. */
  readonly keyFound?: KeyFinding
  /** Sends a request with a key of the service in place of `apiKey` (a test run, record 0013); `fetch` unless given. */
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>
}

/** What one try of a request came to: the HTTP status, or why there is none. */
export const TryWithoutStatus = { Timeout: 'timeout', Unreachable: 'unreachable' } as const
export type TryWithoutStatus = (typeof TryWithoutStatus)[keyof typeof TryWithoutStatus]

/** The tokens of an answer as Gemini counts them (its `usageMetadata`); a count Gemini leaves out is missing. */
export interface GeminiTokens {
  readonly prompt?: number
  readonly answer?: number
  readonly thoughts?: number
  readonly total?: number
}

/**
 * One request to Gemini, all its tries (I-35): the status of each in order, and, for an answered one, the version of the model that answered
 * and its tokens, so that the log can be matched to the quota of tokens a minute.
 */
export interface GeminiRequestReport {
  readonly tries: readonly (number | TryWithoutStatus)[]
  readonly modelVersion?: string
  readonly tokens?: GeminiTokens
}

/** The answer of `generateContent` that the adapter reads: the text of the first candidate, which may be missing, the model's version and the tokens. */
const generateContentResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })).optional() }).optional(),
        finishReason: z.string().optional()
      })
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  modelVersion: z.string().optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      thoughtsTokenCount: z.number().optional(),
      totalTokenCount: z.number().optional()
    })
    .optional()
})
type GenerateContentResponse = z.infer<typeof generateContentResponseSchema>

/** The tries of one request, filled as they are made. */
interface RequestRecord {
  readonly tries: (number | TryWithoutStatus)[]
  answer?: GenerateContentResponse
}

/** The error answer of the Gemini API, of which the adapter reads the message and the reasons. */
const errorResponseSchema = z.object({
  error: z.object({ message: z.string(), details: z.array(z.object({ reason: z.string().optional() })).optional() })
})

/** The reasons Gemini ends an answer with when its rules on content refuse it. */
const BLOCKING_FINISH_REASONS = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII']

const BAD_REQUEST = 400
const REFUSALS = [401, 403]
/** Gemini's reason of a key it does not know, which it answers with a 400. */
const INVALID_KEY_REASON = 'API_KEY_INVALID'

/** The answer was not usable: this is the model's fault and worth one more request. */
class MalformedAnswer extends Error {}

/** The answer of Gemini's rules on content, which says why in place of a text. */
class BlockedAnswer extends MalformedAnswer {}

/**
 * The Gemini API as the language model (design record 0001): structured output with a JSON schema made from the zod schema of the request,
 * temperature 0. A timeout, a rate limit or a transient error of the server (`isTransientStatus`) is retried with backoff (5 tries unless told otherwise, then `LanguageModelUnavailable`); an answer that is not JSON of the schema is asked for once
 * more, and a second one fails with `LanguageModelFailed`. Any other status fails at once, with the message of Gemini's answer.
 */
export class GeminiLanguageModel implements LanguageModel {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly firstBackoffMs: number
  private readonly requestTimeoutMs: number
  private readonly maxTries: number

  constructor(private readonly options: GeminiLanguageModelOptions) {
    this.sleep = options.sleep ?? wait
    this.firstBackoffMs = options.firstBackoffMs ?? FIRST_BACKOFF_MS
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
    this.maxTries = options.maxTries ?? MAX_TRIES_OF_REQUEST
  }

  async generateStructured<Answer>(request: StructuredRequest<Answer>): Promise<Answer> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: `${STRUCTURED_ANSWER_INSTRUCTION}\n\n${request.instruction}` }] },
      contents: [{ role: 'user', parts: [{ text: request.input }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseJsonSchema: z.toJSONSchema(request.answer)
      }
    })
    let lastMalformed: MalformedAnswer | undefined
    for (let tries = 1; tries <= MAX_TRIES_OF_ANSWER; tries++) {
      const { text, blocked } = await this.post(body)
      const answer =
        text === undefined && blocked !== undefined
          ? new BlockedAnswer(`the model's rules on content refused it: ${blocked}`)
          : parseAnswer(text, request.answer)
      if (!(answer instanceof MalformedAnswer)) {
        return answer
      }
      lastMalformed = answer
      this.options.onRefusedAnswer?.(answer.message)
    }
    const Refused = lastMalformed instanceof BlockedAnswer ? LanguageModelContentBlocked : LanguageModelAnswerRefused
    throw new Refused(
      `${String(MAX_TRIES_OF_ANSWER)} answers in a row were not usable: ${lastMalformed?.message ?? ''}`,
      lastMalformed
    )
  }

  /** The model's answer; a transient failure is tried again. Every request is reported once its tries end. */
  private async post(body: string): Promise<ModelAnswer> {
    const record: RequestRecord = { tries: [] }
    try {
      return await retryWithBackoff(() => this.tryOnce(body, record), {
        maxTries: this.maxTries,
        firstBackoffMs: this.firstBackoffMs,
        sleep: this.sleep,
        exhausted: (failure) =>
          new LanguageModelUnavailable(`${failure.message}, tries made: ${String(this.maxTries)}`, failure)
      })
    } finally {
      // A limit of requests that no try got past is the quota used up
      if (record.tries.at(-1) === HttpStatus.TooManyRequests) {
        await this.options.keyFound?.(API_KEY_STATE.QuotaUsedUp)
      }
      this.options.onRequestEnded?.(reportOf(record))
    }
  }

  private async tryOnce(body: string, record: RequestRecord): Promise<ModelAnswer> {
    let response: Response
    try {
      const send = this.options.fetch ?? fetch
      response = await send(
        `${this.options.apiUrl}/v1beta/models/${encodeURIComponent(this.options.model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.options.apiKey },
          body,
          signal: AbortSignal.timeout(this.requestTimeoutMs)
        }
      )
    } catch (error) {
      if (error instanceof ServiceKeysExhausted) throw error
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        record.tries.push(TryWithoutStatus.Timeout)
        throw new RetryableFailure('Gemini did not answer in time')
      }
      record.tries.push(TryWithoutStatus.Unreachable)
      throw new LanguageModelFailed('Gemini could not be reached', error)
    }
    record.tries.push(response.status)
    if (response.status === HttpStatus.TooManyRequests) {
      throw new RetryableFailure('Gemini limited the rate of requests')
    }
    if (isTransientStatus(response.status)) {
      throw new RetryableFailure(`Gemini answered with status ${String(response.status)}`)
    }
    if (!response.ok) {
      const { message, reasons } = await this.errorOf(response)
      if (
        REFUSALS.includes(response.status) ||
        (response.status === BAD_REQUEST && reasons.includes(INVALID_KEY_REASON))
      ) {
        await this.options.keyFound?.(API_KEY_STATE.Invalid)
      }
      throw new LanguageModelFailed(
        `Gemini answered with status ${String(response.status)}${message === '' ? '' : `: ${message}`}`
      )
    }
    let payload: unknown
    try {
      payload = await response.json()
    } catch (error) {
      throw new LanguageModelFailed('Gemini answered with a body that is not JSON', error)
    }
    const parsed = generateContentResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new LanguageModelFailed('Gemini answered in an unexpected shape', parsed.error)
    }
    await this.options.keyFound?.(API_KEY_STATE.Valid)
    record.answer = parsed.data
    return answerOfResponse(parsed.data)
  }

  /**
   * What an error answer says: its message on one line, without the key and cut to `ERROR_MESSAGE_LENGTH`, and the reasons it names; both
   * empty when it cannot be read.
   */
  private async errorOf(response: Response): Promise<{ message: string; reasons: readonly (string | undefined)[] }> {
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return { message: '', reasons: [] }
    }
    const parsed = errorResponseSchema.safeParse(payload)
    if (!parsed.success) return { message: '', reasons: [] }
    const message = parsed.data.error.message
      .replaceAll(this.options.apiKey, '[key]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, ERROR_MESSAGE_LENGTH)
    return { message, reasons: (parsed.data.error.details ?? []).map(({ reason }) => reason) }
  }
}

/** What an answer of Gemini holds: the text of the first candidate, and why its rules on content gave none. */
interface ModelAnswer {
  readonly text: string | undefined
  readonly blocked: string | undefined
}

function answerOfResponse({ candidates, promptFeedback }: GenerateContentResponse): ModelAnswer {
  const first = candidates?.[0]
  const finished = first?.finishReason
  return {
    text: first?.content?.parts?.[0]?.text,
    blocked: promptFeedback?.blockReason ?? BLOCKING_FINISH_REASONS.find((reason) => reason === finished)
  }
}

/** The report of a request from its tries and, when it was answered, the answer's version and tokens. */
function reportOf({ tries, answer }: RequestRecord): GeminiRequestReport {
  if (answer === undefined) {
    return { tries }
  }
  const usage = answer.usageMetadata
  return {
    tries,
    ...(answer.modelVersion === undefined ? {} : { modelVersion: answer.modelVersion }),
    ...(usage === undefined
      ? {}
      : {
          tokens: {
            prompt: usage.promptTokenCount,
            answer: usage.candidatesTokenCount,
            thoughts: usage.thoughtsTokenCount,
            total: usage.totalTokenCount
          }
        })
  }
}

/** The parsed answer, or the reason it is not usable. */
function parseAnswer<Answer>(text: string | undefined, schema: z.ZodType<Answer>): Answer | MalformedAnswer {
  if (text === undefined) {
    return new MalformedAnswer('the model gave no text')
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return new MalformedAnswer('the answer is not JSON', { cause: error })
  }
  const parsed = schema.safeParse(json)
  return parsed.success
    ? parsed.data
    : new MalformedAnswer(`the answer does not follow the schema: ${issuesOf(parsed.error)}`, { cause: parsed.error })
}

/** The first problems of an answer, where and what, cut short: never the answer itself. */
function issuesOf(error: z.ZodError): string {
  return error.issues
    .slice(0, NAMED_ISSUES)
    .map(({ path, message }) => (path.length === 0 ? message : `${path.join('.')}: ${message}`))
    .join('; ')
    .slice(0, ISSUES_LENGTH)
}
