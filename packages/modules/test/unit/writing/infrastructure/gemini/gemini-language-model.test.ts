import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { jest } from '@jest/globals'
import { z } from 'zod'

import { LanguageModelContentBlocked } from '../../../../../src/writing/application/language-model-content-blocked.js'
import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import {
  GeminiLanguageModel,
  type GeminiRequestReport,
  TryWithoutStatus
} from '../../../../../src/writing/infrastructure/gemini/gemini-language-model.js'

const request = { instruction: 'Judge.', input: 'Item c1', answer: z.object({ verdict: z.string() }) }
const answer = (): Response =>
  Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: 'keep' }) }] } }] })
const status = (code: number): Response => Response.json({ error: { code } }, { status: code })

describe('GeminiLanguageModel (statuses)', () => {
  const sleeps: number[] = []
  const model = new GeminiLanguageModel({
    apiKey: 'k',
    apiUrl: 'http://gemini.invalid',
    model: 'm',
    sleep: (ms) => {
      sleeps.push(ms)
      return Promise.resolve()
    }
  })
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    sleeps.length = 0
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('tries again after a 503 and returns the next answer', async () => {
    fetchMock.mockResolvedValueOnce(status(503)).mockResolvedValueOnce(answer())

    await expect(model.generateStructured(request)).resolves.toEqual({ verdict: 'keep' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sleeps).toEqual([5000])
  })

  it('fails with LanguageModelFailed when every try answers 503', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(status(503)))

    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('does not try again after a 400', async () => {
    fetchMock.mockResolvedValueOnce(status(400))

    await expect(model.generateStructured(request)).rejects.toThrow(/status 400/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('GeminiLanguageModel (the report of each request, I-35)', () => {
  const reports: GeminiRequestReport[] = []
  const model = new GeminiLanguageModel({
    apiKey: 'k',
    apiUrl: 'http://gemini.invalid',
    model: 'm',
    maxTries: 3,
    sleep: () => Promise.resolve(),
    onRequestEnded: (report) => {
      reports.push(report)
    }
  })
  const answerWithUsage = (): Response =>
    Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: 'keep' }) }] } }],
      modelVersion: 'gemini-3.5-flash-lite',
      usageMetadata: {
        promptTokenCount: 20512,
        candidatesTokenCount: 6811,
        thoughtsTokenCount: 912,
        totalTokenCount: 28235
      }
    })
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    reports.length = 0
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('reports the status of every try, the version of the model and its tokens', async () => {
    fetchMock
      .mockResolvedValueOnce(status(503))
      .mockResolvedValueOnce(status(429))
      .mockResolvedValueOnce(answerWithUsage())

    await model.generateStructured(request)

    expect(reports).toEqual([
      {
        tries: [503, 429, 200],
        modelVersion: 'gemini-3.5-flash-lite',
        tokens: { prompt: 20512, answer: 6811, thoughts: 912, total: 28235 }
      }
    ])
  })

  it('reports an answer that names no version and no tokens by its tries alone', async () => {
    fetchMock.mockResolvedValueOnce(answer())

    await model.generateStructured(request)

    expect(reports).toEqual([{ tries: [200] }])
  })

  it('reports a request whose tries are spent, a timeout among them', async () => {
    fetchMock
      .mockResolvedValueOnce(status(503))
      .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
      .mockResolvedValueOnce(status(503))

    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)

    expect(reports).toEqual([{ tries: [503, TryWithoutStatus.Timeout, 503] }])
  })

  it('reports a request that could not reach Gemini, and one refused at once', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(status(400))

    await expect(model.generateStructured(request)).rejects.toThrow('Gemini could not be reached')
    await expect(model.generateStructured(request)).rejects.toThrow(/status 400/)

    expect(reports).toEqual([{ tries: [TryWithoutStatus.Unreachable] }, { tries: [400] }])
  })

  it('reports each request of an answer that is asked for again', async () => {
    const unusable = Response.json({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] })
    fetchMock.mockResolvedValueOnce(unusable).mockResolvedValueOnce(answerWithUsage())

    await model.generateStructured(request)

    expect(reports.map(({ tries }) => tries)).toEqual([[200], [200]])
  })
})

describe('GeminiLanguageModel (what a request finds of the key, task 12.13)', () => {
  const found: string[] = []
  const model = new GeminiLanguageModel({
    apiKey: 'k',
    apiUrl: 'http://gemini.invalid',
    model: 'm',
    maxTries: 2,
    sleep: () => Promise.resolve(),
    keyFound: (state) => {
      found.push(state)
      return Promise.resolve()
    }
  })
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    found.length = 0
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('tells that the key works on an answer', async () => {
    fetchMock.mockResolvedValueOnce(answer())

    await model.generateStructured(request)

    expect(found).toEqual(['valid'])
  })

  it('tells that Gemini refuses the key, by the status or by the reason of a 400', async () => {
    const unknown = { error: { message: 'API key not valid', details: [{ reason: 'API_KEY_INVALID' }] } }
    fetchMock.mockResolvedValueOnce(status(401)).mockResolvedValueOnce(Response.json(unknown, { status: 400 }))

    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)
    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)

    expect(found).toEqual(['invalid', 'invalid'])
  })

  it('tells that the quota is used up when no try gets past the limit of requests', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(status(429)))

    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)

    expect(found).toEqual(['quota_used_up'])
  })

  it('tells nothing of the key after a limit that passes, or a bad request of another kind', async () => {
    fetchMock.mockResolvedValueOnce(status(429)).mockResolvedValueOnce(answer()).mockResolvedValueOnce(status(400))

    await model.generateStructured(request)
    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)

    expect(found).toEqual(['valid'])
  })
})

describe('GeminiLanguageModel (a test run, record 0013)', () => {
  const model = (fetch: (url: string, init: RequestInit) => Promise<Response>): GeminiLanguageModel =>
    new GeminiLanguageModel({ apiKey: 'held', apiUrl: 'https://gemini.example', model: 'm', fetch })

  it.each([
    ['the prompt is blocked', { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }],
    ['the answer is ended for safety', { candidates: [{ finishReason: 'SAFETY' }] }]
  ])('says that its rules on content refused a request when %s', async (_name, body) => {
    let asked = 0
    const blocked = model(() => {
      asked += 1
      return Promise.resolve(Response.json(body))
    })

    await expect(blocked.generateStructured(request)).rejects.toThrow(LanguageModelContentBlocked)
    expect(asked).toBe(2)
  })

  it('takes an answer with no text for another reason as unusable, not as refused', async () => {
    const empty = model(() => Promise.resolve(Response.json({ candidates: [{ finishReason: 'MAX_TOKENS' }] })))

    const failure = await empty.generateStructured(request).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(LanguageModelFailed)
    expect(failure).not.toBeInstanceOf(LanguageModelContentBlocked)
  })

  it('sends its requests by the way it is given, and lets the exhaustion of the keys pass as it is', async () => {
    const asked: string[] = []
    await model((url) => {
      asked.push(url)
      return Promise.resolve(answer())
    }).generateStructured(request)
    const exhausted = new ServiceKeysExhausted('gemini')

    expect(asked).toEqual(['https://gemini.example/v1beta/models/m:generateContent'])
    await expect(model(() => Promise.reject(exhausted)).generateStructured(request)).rejects.toBe(exhausted)
  })
})
