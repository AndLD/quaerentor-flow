import { jest } from '@jest/globals'
import { z } from 'zod'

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
