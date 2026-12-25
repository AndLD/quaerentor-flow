import {
  FIXED_ITEM_TEST_PROBLEM,
  type FixedItemTest,
  type FixedItemTestProblem,
  type FixedItemTestResult,
  secretNamesOfRequest
} from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { BotOwner, Bots } from '../../../bots/index.js'
import {
  DATA_REQUEST_TEST_FAILURE,
  DataRequestFailed,
  DataRequestRefused,
  type DataRequestSpec,
  type DataRequestTests
} from '../../../search/index.js'
import type { ApiFieldSettings, ApiRequestSettings } from '../../domain/fixed-item.js'
import { checkedValue } from '../../domain/fixed-item-values.js'
import { dataRequestOf, type PostDate, placeOf, rawValueOf } from './api-item.js'
import { hidden } from './secret-values.js'

/** Why a test was not made. */
export const FIXED_ITEM_TEST_FAILURE = {
  /** No such bot of the user. */
  NotFound: 'not-found',
  LimitReached: DATA_REQUEST_TEST_FAILURE.LimitReached
} as const
export type FixedItemTestFailure = (typeof FIXED_ITEM_TEST_FAILURE)[keyof typeof FIXED_ITEM_TEST_FAILURE]

/** The token of `FixedItemTests` among the providers. */
export const FIXED_ITEM_TESTS = Symbol('FixedItemTests')

/** The most characters of an answer a test shows. */
export const SHOWN_ANSWER_LENGTH = 20_000

type Answered = { readonly body: string } | { readonly problem: FixedItemTestProblem }

/** The request for the date, or nothing when the date makes its address one that cannot be read. */
function specOf(
  request: ApiRequestSettings,
  date: PostDate,
  secrets: Readonly<Record<string, string>>
): DataRequestSpec | undefined {
  try {
    return dataRequestOf(request, date, secrets)
  } catch {
    // Only the address can fail here: the rest of the request is copied as it is
    return undefined
  }
}

/** What a field's reading shows, with no value of a secret in it: a value read from a decoded answer may be one that the masked text no longer shows. */
function hiddenIn(
  result: FixedItemTestResult['values'][number],
  values: readonly string[]
): FixedItemTestResult['values'][number] {
  const { name, value, problem } = result
  return {
    name,
    ...(value !== undefined && { value: hidden(value, values) }),
    ...(problem !== undefined && {
      problem: {
        code: problem.code,
        ...(problem.detail !== undefined && { detail: hidden(problem.detail, values) })
      }
    })
  }
}

/**
 * The test of a fixed item's requests (product: data requests): each sent now as in a run, under the same guards, and counted against the
 * user's daily tests; the answer is shown, and the value each field picks. The secrets are those given with the test, since the API
 * cannot open a saved one (record 0008), and they are hidden, in any form, in an answer or an error that repeats them (I-196).
 */
export class FixedItemTests {
  constructor(
    private readonly bots: Pick<Bots, 'read'>,
    private readonly tests: Pick<DataRequestTests, 'test'>,
    private readonly textAt: (html: string, selector: string) => string | undefined,
    private readonly clock: Clock
  ) {}

  async test(
    owner: BotOwner,
    botId: string,
    item: FixedItemTest
  ): Promise<Result<FixedItemTestResult, FixedItemTestFailure>> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return failed(FIXED_ITEM_TEST_FAILURE.NotFound)
    const date = { at: this.clock.now(), timeZone: bot.value.configuration.timeZone }
    const answers = new Map<string, Answered>()
    for (const request of item.requests) {
      const answer = await this.send(owner.id, request, date, item.secrets)
      if (answer === FIXED_ITEM_TEST_FAILURE.LimitReached) return failed(answer)
      answers.set(request.id, answer)
    }
    const given = item.secrets.map((secret) => secret.value)
    const fields = item.fields.map(({ request, ...field }) => ({
      ...field,
      request: request ?? item.requests[0]?.id ?? ''
    }))
    return succeeded({
      answers: [...answers].map(([requestId, answer]) =>
        'body' in answer
          ? {
              requestId,
              body: answer.body.slice(0, SHOWN_ANSWER_LENGTH),
              cut: answer.body.length > SHOWN_ANSWER_LENGTH
            }
          : { requestId, cut: false, problem: answer.problem }
      ),
      values: fields.map((field) => hiddenIn(this.valueOf(field, answers.get(field.request)), given))
    })
  }

  private async send(
    userId: string,
    request: ApiRequestSettings,
    date: PostDate,
    given: FixedItemTest['secrets']
  ): Promise<Answered | typeof FIXED_ITEM_TEST_FAILURE.LimitReached> {
    const secrets: Record<string, string> = {}
    const missing: string[] = []
    for (const name of secretNamesOfRequest(request)) {
      const secret = given.find((one) => one.name === name)
      if (secret === undefined) missing.push(name)
      else secrets[name] = secret.value
    }
    if (missing.length > 0) {
      return { problem: { code: FIXED_ITEM_TEST_PROBLEM.KeyMissing, detail: missing.join(', ') } }
    }
    const values = Object.values(secrets)
    const spec = specOf(request, date, secrets)
    if (spec === undefined) {
      return { problem: { code: FIXED_ITEM_TEST_PROBLEM.Failed, detail: 'the address cannot be read' } }
    }
    try {
      const sent = await this.tests.test(userId, spec)
      if (!sent.ok) return FIXED_ITEM_TEST_FAILURE.LimitReached
      return { body: hidden(sent.value.body, values) }
    } catch (error) {
      if (error instanceof DataRequestRefused) {
        return { problem: { code: FIXED_ITEM_TEST_PROBLEM.Refused, detail: hidden(error.refusal, values) } }
      }
      if (error instanceof DataRequestFailed) {
        return { problem: { code: FIXED_ITEM_TEST_PROBLEM.Failed, detail: hidden(error.reason, values) } }
      }
      throw error
    }
  }

  private valueOf(field: ApiFieldSettings, answer: Answered | undefined): FixedItemTestResult['values'][number] {
    const { name } = field
    // A field of a request that gave no answer, or that names none of them, has nothing to read
    if (answer === undefined || !('body' in answer)) {
      return { name, problem: { code: FIXED_ITEM_TEST_PROBLEM.NotFound } }
    }
    const raw = rawValueOf(field, answer.body, this.textAt)
    if ('notJson' in raw) return { name, problem: { code: FIXED_ITEM_TEST_PROBLEM.NotJson } }
    if (raw.value === undefined) {
      return { name, problem: { code: FIXED_ITEM_TEST_PROBLEM.NotFound, detail: placeOf(field) } }
    }
    const checked = checkedValue(raw.value, field)
    return 'problem' in checked
      ? { name, problem: { code: FIXED_ITEM_TEST_PROBLEM.Invalid, detail: checked.problem } }
      : { name, value: checked.text }
  }
}
