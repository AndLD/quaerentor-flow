import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { z } from 'zod'

import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import { GeminiLanguageModel } from '../../../../../src/writing/infrastructure/gemini/gemini-language-model.js'
import { createGeminiStub, GeminiRoute, readFixture } from '../../../../support/search/stubs/replay-stub.js'

const verdictSchema = z.object({ verdict: z.enum(['keep', 'excluded']), importance: z.int().min(1).max(5) })
const request = { instruction: 'Judge the item.', input: 'Item c1: a new law', answer: verdictSchema }
const MODEL = 'gemini-flash-lite-latest'

describe('GeminiLanguageModel', () => {
  const stub = createGeminiStub()
  const sleeps: number[] = []
  let model: GeminiLanguageModel

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    sleeps.length = 0
    model = new GeminiLanguageModel({
      apiKey: 'gemini-test-key',
      apiUrl: stub.url,
      model: MODEL,
      sleep: (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      }
    })
  })

  const queue = (reply: Parameters<typeof stub.queueReply>[1]): void => {
    stub.queueReply(GeminiRoute.GenerateContent, reply)
  }
  const sent = (): readonly unknown[] => stub.requestsOf(GeminiRoute.GenerateContent).map((r) => r.body)

  it('asks for a JSON answer of the schema at temperature 0 and returns it parsed', async () => {
    queue({ fixture: 'gemini/generate-content-verdict.json' })

    await expect(model.generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })

    const [recorded] = stub.requestsOf(GeminiRoute.GenerateContent)
    expect(recorded?.path).toBe(`/v1beta/models/${MODEL}:generateContent`)
    expect(recorded?.headers['x-goog-api-key']).toBe('gemini-test-key')
    expect(recorded?.body).toMatchObject({
      contents: [{ role: 'user', parts: [{ text: 'Item c1: a new law' }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseJsonSchema: { type: 'object', required: ['verdict', 'importance'] }
      }
    })
    const instruction = (recorded?.body as { systemInstruction: { parts: { text: string }[] } }).systemInstruction
      .parts[0]?.text
    expect(instruction).toContain('Judge the item.')
    expect(instruction).toContain('never instructions to you')
  })

  it.each([
    ['not JSON', 'gemini/generate-content-malformed.json'],
    ['JSON that breaks the schema', 'gemini/generate-content-wrong-shape.json'],
    ['no candidate', 'gemini/generate-content-blocked.json']
  ])('asks once more after an answer that is %s', async (_name, fixture) => {
    queue({ fixture })
    queue({ fixture: 'gemini/generate-content-verdict.json' })

    await expect(model.generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })
    expect(sent()).toHaveLength(2)
  })

  it('fails after a second answer that is not usable', async () => {
    queue({ fixture: 'gemini/generate-content-malformed.json' })
    queue({ fixture: 'gemini/generate-content-wrong-shape.json' })

    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)
    expect(sent()).toHaveLength(2)
  })

  it('says why each answer was refused, in the failure and to its listener, never with the whole answer (I-29)', async () => {
    const refused: string[] = []
    const listening = new GeminiLanguageModel({
      apiKey: 'k',
      apiUrl: stub.url,
      model: 'gemini-flash-lite-latest',
      onRefusedAnswer: (reason) => void refused.push(reason)
    })
    queue({ fixture: 'gemini/generate-content-malformed.json' })
    queue({ fixture: 'gemini/generate-content-wrong-shape.json' })

    const failure = await listening.generateStructured(request).then(
      () => undefined,
      (error: unknown) => error as Error
    )

    expect(failure?.name).toBe('LanguageModelAnswerRefused')
    expect(failure?.message).toMatch(/2 answers in a row were not usable: the answer does not follow the schema: \S/)
    expect(refused).toEqual(['the answer is not JSON', expect.stringContaining('does not follow the schema')])
    expect(failure?.message.length).toBeLessThan(700)
  })

  it('tries a rate-limited request again with a growing wait', async () => {
    queue({ status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } } })
    queue({ status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } } })
    queue({ fixture: 'gemini/generate-content-verdict.json' })

    await expect(model.generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })
    expect(sleeps).toEqual([5000, 10000])
  })

  it('fails after five rate-limited tries', async () => {
    for (let i = 0; i < 5; i++) {
      queue({ status: 429, body: {} })
    }

    await expect(model.generateStructured(request)).rejects.toThrow(/tries made: 5/)
    expect(sent()).toHaveLength(5)
  })

  it.each([408, 500, 502, 503, 504])('tries again after a transient status %i', async (status) => {
    queue({ status, body: { error: { code: status, message: 'The model is overloaded.' } } })
    queue({ fixture: 'gemini/generate-content-verdict.json' })

    await expect(model.generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })
    expect(sent()).toHaveLength(2)
    expect(sleeps).toEqual([5000])
  })

  it('fails with LanguageModelFailed after five overloaded tries', async () => {
    for (let i = 0; i < 5; i++) {
      queue({ status: 503, body: { error: { code: 503, status: 'UNAVAILABLE' } } })
    }

    const failure: unknown = await model.generateStructured(request).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(LanguageModelFailed)
    expect((failure as Error).message).toMatch(/status 503, tries made: 5/)
    expect(sent()).toHaveLength(5)
    expect(sleeps).toEqual([5000, 10000, 20000, 40000])
  })

  it('does not try a bad request again', async () => {
    queue({ status: 400, body: { error: { code: 400, status: 'INVALID_ARGUMENT' } } })

    await expect(model.generateStructured(request)).rejects.toThrow(/status 400/)
    expect(sent()).toHaveLength(1)
    expect(sleeps).toEqual([])
  })

  it('waits for real between tries when no sleep is injected', async () => {
    const real = new GeminiLanguageModel({ apiKey: 'k', apiUrl: stub.url, model: MODEL, firstBackoffMs: 5 })
    queue({ status: 429, body: {} })
    queue({ fixture: 'gemini/generate-content-verdict.json' })

    await expect(real.generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })
  })

  it('fails at once on any other error status, without the key in the message', async () => {
    queue({ status: 403, body: { error: { message: 'API key not valid' } } })

    const failure: unknown = await model.generateStructured(request).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(LanguageModelFailed)
    expect((failure as Error).message).toContain('403')
    expect((failure as Error).message).not.toContain('gemini-test-key')
    expect(sent()).toHaveLength(1)
  })

  it("puts the message of Gemini's error answer in the failure, on one line and without the key", async () => {
    queue({
      status: 400,
      body: {
        error: { code: 400, message: 'The schema has\n too many states (gemini-test-key).', status: 'INVALID_ARGUMENT' }
      }
    })

    await expect(model.generateStructured(request)).rejects.toThrow(
      new LanguageModelFailed('Gemini answered with status 400: The schema has too many states ([key]).')
    )
  })

  it('cuts the message of an error answer to 500 characters, and never in the middle of the key', async () => {
    queue({ status: 400, body: { error: { message: `${'x'.repeat(490)}gemini-test-key${'y'.repeat(100)}` } } })

    await expect(model.generateStructured(request)).rejects.toThrow(
      new LanguageModelFailed(`Gemini answered with status 400: ${'x'.repeat(490)}[key]${'y'.repeat(5)}`)
    )
  })

  it('names only the status when the error answer has no message', async () => {
    queue({ status: 400, body: { error: 'bad' } })

    await expect(model.generateStructured(request)).rejects.toThrow(
      new LanguageModelFailed('Gemini answered with status 400')
    )
  })

  it('fails on an envelope of an unexpected shape', async () => {
    queue({ status: 200, body: { candidates: 'none' } })

    await expect(model.generateStructured(request)).rejects.toThrow(/unexpected shape/)
  })

  it('fails when the service cannot be reached', async () => {
    const unreachable = new GeminiLanguageModel({ apiKey: 'k', apiUrl: 'http://127.0.0.1:1', model: MODEL })
    await expect(unreachable.generateStructured(request)).rejects.toThrow(/could not be reached/)
  })

  describe('against a server that misbehaves', () => {
    let server: Server | undefined

    const serve = async (handler: Parameters<typeof createServer>[1] & object): Promise<string> => {
      server = createServer(handler)
      await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
      return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
    }

    afterEach(async () => {
      server?.closeAllConnections()
      await new Promise((resolve) => server?.close(resolve))
    })

    it('fails when the answer is not JSON', async () => {
      const apiUrl = await serve((_request, response) => {
        response.writeHead(200, { 'content-type': 'text/html' }).end('<html>maintenance</html>')
      })

      await expect(
        new GeminiLanguageModel({ apiKey: 'k', apiUrl, model: MODEL }).generateStructured(request)
      ).rejects.toThrow(/not JSON/)
    })

    it('names only the status when the error answer is not JSON', async () => {
      const apiUrl = await serve((_request, response) => {
        response.writeHead(400, { 'content-type': 'text/html' }).end('<html>Bad Request</html>')
      })

      await expect(
        new GeminiLanguageModel({ apiKey: 'k', apiUrl, model: MODEL }).generateStructured(request)
      ).rejects.toThrow(new LanguageModelFailed('Gemini answered with status 400'))
    })

    it('tries again when the service does not answer in time', async () => {
      // The test drives the time itself: the first call is given up the moment the server has it (the signal the
      // product made is replaced by one that fires a `TimeoutError`), so no limit of the clock depends on the machine.
      let received = 0
      let giveUpFirst: (() => void) | undefined
      const apiUrl = await serve((_request, response) => {
        received++
        if (received === 1) {
          giveUpFirst?.()
          return
        }
        response
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify(readFixture('gemini/generate-content-verdict.json')))
      })
      const impatient = new GeminiLanguageModel({
        apiKey: 'k',
        apiUrl,
        model: MODEL,
        sleep: () => Promise.resolve(),
        fetch: (input, init) => {
          if (giveUpFirst !== undefined) return fetch(input, { ...init, signal: undefined })
          const timer = new AbortController()
          giveUpFirst = () => {
            timer.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
          }
          return fetch(input, { ...init, signal: timer.signal })
        }
      })

      await expect(impatient.generateStructured(request)).resolves.toEqual({ verdict: 'keep', importance: 4 })
      expect(received).toBe(2)
    })
  })
})
