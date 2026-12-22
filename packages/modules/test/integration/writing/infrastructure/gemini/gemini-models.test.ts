import { systemClock } from '@quaerentor/kernel'
import { jest } from '@jest/globals'
import { z } from 'zod'
import { createLogger } from '../../../../../src/logging/index.js'
import { GeminiModels } from '../../../../../src/writing/infrastructure/gemini-models.js'
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../../../../support/search/stubs/replay-stub.js'

describe('GeminiModels', () => {
  const stub = createGeminiStub()

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  it('waits a minute for one answer of the first model and three for one of the second, as 0.1.x does (I-58)', async () => {
    const waits = jest.spyOn(AbortSignal, 'timeout')
    for (const answer of ['not the shape', 'not the shape either', { verdict: 'keep' }])
      stub.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    const models = new GeminiModels(
      { apiUrl: stub.url, model: 'first', fallbackModel: 'second' },
      createLogger({ service: 'test', level: 'silent' }),
      systemClock
    )

    await models.modelOf('k').generateStructured({
      instruction: 'Judge the item.',
      input: 'Item c1',
      answer: z.object({ verdict: z.string() }),
      secondModelOnRefusal: true
    })

    expect(waits.mock.calls.map(([ms]) => ms)).toEqual([60_000, 60_000, 180_000])
    waits.mockRestore()
  })

  it("sends every request of a test run's model by the way it is given", async () => {
    stub.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ verdict: 'keep' }))
    const sent: string[] = []
    const models = new GeminiModels(
      { apiUrl: stub.url, model: 'first', fallbackModel: undefined },
      createLogger({ service: 'test', level: 'silent' }),
      systemClock
    )

    await models
      .modelOf('held', undefined, (url, init) => {
        sent.push(url)
        return fetch(url, init)
      })
      .generateStructured({ instruction: 'Judge.', input: 'Item c1', answer: z.object({ verdict: z.string() }) })

    expect(sent).toEqual([`${stub.url}/v1beta/models/first:generateContent`])
  })
})
