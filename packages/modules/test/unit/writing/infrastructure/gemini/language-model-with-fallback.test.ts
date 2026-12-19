import { jest } from '@jest/globals'
import { z } from 'zod'

import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import { LanguageModelUnavailable } from '../../../../../src/writing/application/language-model-unavailable.js'
import type { LanguageModel } from '../../../../../src/writing/application/language-model.js'
import { LanguageModelWithFallback } from '../../../../../src/writing/infrastructure/gemini/language-model-with-fallback.js'

const MINUTE = 60_000
const request = { instruction: 'Judge.', input: 'c1', answer: z.string() }

describe('the memory of an overload of the first model (I-27)', () => {
  let now: number
  let asked: string[]
  let firstIsUp: boolean
  let firstRefuses: boolean

  /** A model that records that it was asked, and fails as the flags say. */
  const modelNamed = (name: string): LanguageModel => ({
    generateStructured: <Answer>(): Promise<Answer> => {
      asked.push(name)
      if (name !== 'second' && firstRefuses) {
        return Promise.reject(new LanguageModelFailed('refused'))
      }
      if (name !== 'second' && !firstIsUp) {
        return Promise.reject(new LanguageModelUnavailable('overloaded', new Error('503')))
      }
      return Promise.resolve(name as Answer)
    }
  })

  const withModels = (hasSecond = true): LanguageModelWithFallback =>
    new LanguageModelWithFallback(
      { name: 'first', model: modelNamed('all tries'), onceModel: modelNamed('one try') },
      hasSecond ? { name: 'second', model: modelNamed('second') } : undefined,
      { info: jest.fn(), warn: jest.fn() },
      { now: () => new Date(now) }
    )

  const askedBy = async (model: LanguageModelWithFallback): Promise<string[]> => {
    asked = []
    await model.generateStructured(request).catch(() => undefined)
    return asked
  }

  beforeEach(() => {
    now = 0
    firstIsUp = false
    firstRefuses = false
  })

  it('gives the first model one try for the next requests of an overload', async () => {
    const model = withModels()

    expect(await askedBy(model)).toEqual(['all tries', 'second'])
    now = 9 * MINUTE
    expect(await askedBy(model)).toEqual(['one try', 'second'])
  })

  it('gives it all its tries again after ten minutes, which one try did not start again', async () => {
    const model = withModels()
    await askedBy(model)
    now = 9 * MINUTE
    await askedBy(model)

    now = 10 * MINUTE
    expect(await askedBy(model)).toEqual(['all tries', 'second'])
    now = 11 * MINUTE
    expect(await askedBy(model)).toEqual(['one try', 'second'])
  })

  it('ends the memory when the first model answers', async () => {
    const model = withModels()
    await askedBy(model)

    firstIsUp = true
    expect(await askedBy(model)).toEqual(['one try'])
    firstIsUp = false
    expect(await askedBy(model)).toEqual(['all tries', 'second'])
  })

  it('keeps the memory when the first model refuses a request', async () => {
    const model = withModels()
    await askedBy(model)

    firstRefuses = true
    expect(await askedBy(model)).toEqual(['one try'])
    firstRefuses = false
    expect(await askedBy(model)).toEqual(['one try', 'second'])
  })

  it('changes nothing without a second model', async () => {
    const model = withModels(false)

    expect(await askedBy(model)).toEqual(['all tries'])
    expect(await askedBy(model)).toEqual(['all tries'])
  })
})
