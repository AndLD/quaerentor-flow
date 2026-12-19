import { currentContext, runInContext } from '../../src/index.js'

describe('the context of the log lines', () => {
  it('adds the ids of the work inside to those around it, and ends with it', async () => {
    await runInContext({ correlationId: 'c', userId: 'u' }, async () => {
      await runInContext({ runId: 'r' }, async () => {
        await Promise.resolve()
        expect(currentContext()).toEqual({ correlationId: 'c', userId: 'u', runId: 'r' })
      })
      expect(currentContext()).toEqual({ correlationId: 'c', userId: 'u' })
    })

    expect(currentContext()).toEqual({})
  })
})
