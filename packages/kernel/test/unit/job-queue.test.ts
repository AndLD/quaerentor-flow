import { DEFAULT_RUNNER_GROUP, PassingFailure, runnerGroupSchema, STAGE, stageQueueName } from '../../src/index.js'

describe('the names and failures of the queue', () => {
  it("names a group's queue of a stage, the default group's when none is given", () => {
    expect(stageQueueName(STAGE.Search, 'fast')).toBe('fast.search')
    expect(stageQueueName(STAGE.Runs)).toBe(`${DEFAULT_RUNNER_GROUP}.runs`)
  })

  it('keeps the wait that the other side named in a passing failure', () => {
    expect(new PassingFailure('too many requests', 500)).toMatchObject({ name: 'PassingFailure', retryAfterMs: 500 })
    expect(new PassingFailure('timeout').retryAfterMs).toBeUndefined()
  })

  it('takes a name of a group that breaks no name of a queue, the default one when none is given', () => {
    expect(runnerGroupSchema.parse(undefined)).toBe(DEFAULT_RUNNER_GROUP)
    expect(runnerGroupSchema.parse('proxy-2')).toBe('proxy-2')
    for (const name of ['', 'a.b', 'a:b', 'Proxy', '-x']) expect(runnerGroupSchema.safeParse(name).success).toBe(false)
  })
})
