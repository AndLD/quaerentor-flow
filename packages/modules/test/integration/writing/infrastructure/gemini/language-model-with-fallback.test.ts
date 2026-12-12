import { jest } from '@jest/globals'
import { z } from 'zod'

import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import { GeminiLanguageModel } from '../../../../../src/writing/infrastructure/gemini/gemini-language-model.js'
import {
  LanguageModelWithFallback,
  type FirstLanguageModel
} from '../../../../../src/writing/infrastructure/gemini/language-model-with-fallback.js'
import { createGeminiStub, GeminiRoute } from '../../../../support/search/stubs/replay-stub.js'

const request = {
  instruction: 'Judge the item.',
  input: 'Item c1: a new law',
  answer: z.object({ verdict: z.enum(['keep', 'excluded']), importance: z.int() })
}
const overloaded = { status: 503, body: { error: { code: 503, status: 'UNAVAILABLE' } } }
const verdict = { fixture: 'gemini/generate-content-verdict.json' }

describe('LanguageModelWithFallback', () => {
  const stub = createGeminiStub()
  const logger = { info: jest.fn(), warn: jest.fn() }

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
  })

  const gemini = (name: string, maxTries?: number): GeminiLanguageModel =>
    new GeminiLanguageModel({
      apiKey: 'k',
      apiUrl: stub.url,
      model: name,
      sleep: () => Promise.resolve(),
      ...(maxTries !== undefined && { maxTries })
    })
  const first = (): FirstLanguageModel => ({ name: 'first', model: gemini('first'), onceModel: gemini('first', 1) })
  const clock = { now: () => new Date('2026-12-08T17:00:00Z') }
  const withFallback = (): LanguageModelWithFallback =>
    new LanguageModelWithFallback(first(), { name: 'second', model: gemini('second') }, logger, clock)
  const queue = (...replies: Parameters<typeof stub.queueReply>[1][]): void => {
    for (const reply of replies) {
      stub.queueReply(GeminiRoute.GenerateContent, reply)
    }
  }
  /** The models asked, in order. */
  const asked = (): (string | undefined)[] =>
    stub.requestsOf(GeminiRoute.GenerateContent).map(({ path }) => /models\/(.+):generateContent/.exec(path)?.[1])
  const five = <T>(value: T): T[] => Array.from({ length: 5 }, () => value)

  it('asks only the first model while it answers, and logs which one answered', async () => {
    queue(overloaded, verdict)

    await expect(withFallback().generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })

    expect(asked()).toEqual(['first', 'first'])
    expect(logger.info).toHaveBeenCalledWith({ model: 'first' }, 'the language model answered')
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it.each([
    ['an overload', overloaded],
    ['a rate limit', { status: 429, body: {} }]
  ])('asks the second model after five tries spent on %s, and logs it', async (_name, reply) => {
    queue(...five(reply), verdict)

    await expect(withFallback().generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })

    expect(asked()).toEqual([...five('first'), 'second'])
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'first', fallbackModel: 'second' }),
      'the language model is not available, the second one is asked'
    )
    expect(logger.info.mock.calls).toEqual([[{ model: 'second' }, 'the language model answered']])
  })

  it('asks the first model once for the next request of an overload, then the second (I-27)', async () => {
    queue(...five(overloaded), verdict, overloaded, verdict)
    const model = withFallback()

    await model.generateStructured(request)
    await model.generateStructured(request)

    expect(asked()).toEqual([...five('first'), 'second', 'first', 'second'])
  })

  it('does not send a refused request to the second model', async () => {
    queue({ status: 400, body: { error: { code: 400, message: 'Too many states.' } } })

    await expect(withFallback().generateStructured(request)).rejects.toThrow(/status 400: Too many states/)
    expect(asked()).toEqual(['first'])
  })

  it('sends a request that asks for it to the second model after two answers of the first that cannot be used (I-29)', async () => {
    const wrongShape = { fixture: 'gemini/generate-content-wrong-shape.json' }
    queue(wrongShape, wrongShape, verdict)

    await expect(withFallback().generateStructured({ ...request, secondModelOnRefusal: true })).resolves.toEqual({
      verdict: 'keep',
      importance: 4
    })

    expect(asked()).toEqual(['first', 'first', 'second'])
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'first',
        fallbackModel: 'second',
        reason: expect.stringContaining('the answer does not follow the schema') as string
      }),
      'no answer of the language model could be used, the second one is asked'
    )
  })

  it('does not send a request to the second model when the answers of the first are not usable', async () => {
    const malformed = { fixture: 'gemini/generate-content-malformed.json' }
    queue(malformed, malformed)

    await expect(withFallback().generateStructured(request)).rejects.toThrow(/not usable/)
    expect(asked()).toEqual(['first', 'first'])
  })

  it('fails when the second model is not available either', async () => {
    queue(...five(overloaded), ...five(overloaded))

    await expect(withFallback().generateStructured(request)).rejects.toThrow(LanguageModelFailed)
    expect(asked()).toEqual([...five('first'), ...five('second')])
  })

  it('fails after the tries of the first model when there is no second one', async () => {
    queue(...five(overloaded))

    await expect(
      new LanguageModelWithFallback(first(), undefined, logger, clock).generateStructured(request)
    ).rejects.toThrow(/status 503, tries made: 5/)
    expect(asked()).toEqual(five('first'))
  })
})
