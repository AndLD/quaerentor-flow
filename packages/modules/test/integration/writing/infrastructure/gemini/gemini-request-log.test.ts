import { jest } from '@jest/globals'
import { systemClock } from '@quaerentor/kernel'
import { z } from 'zod'
import { createLogger } from '../../../../../src/logging/index.js'
import { GeminiModels } from '../../../../../src/writing/infrastructure/gemini-models.js'
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../../../../support/search/stubs/replay-stub.js'

describe("GeminiModels' log", () => {
  const stub = createGeminiStub()

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  it('writes one line a request with its tries, the version that answered and its tokens, and no key (I-56)', async () => {
    const log = createLogger({ service: 'test', level: 'silent' })
    const info = jest.spyOn(log, 'info')
    stub.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ verdict: 'keep' }))
    const key = `AIza${'k'.repeat(35)}`

    await new GeminiModels({ apiUrl: stub.url, model: 'first', fallbackModel: undefined }, log, systemClock)
      .modelOf(key)
      .generateStructured({ instruction: 'Judge.', input: 'c1', answer: z.object({ verdict: z.string() }) })

    const lines = info.mock.calls.filter((line) => (line as unknown[])[1] === 'a request to the language model ended')
    expect(lines).toHaveLength(1)
    expect(lines[0]?.[0]).toMatchObject({ model: 'first', tries: [200] })
    expect(lines[0]?.[0]).toHaveProperty('modelVersion', expect.any(String))
    expect(lines[0]?.[0]).toHaveProperty('tokens.total', expect.any(Number))
    expect(JSON.stringify(info.mock.calls)).not.toContain(key)
  })
})
