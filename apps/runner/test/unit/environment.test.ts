import { DEFAULT_RUNNER_GROUP, readEnvironment } from '@quaerentor/kernel'
import { environmentSchema, stageConcurrencyOf } from '../../src/environment.js'

describe("the runner's environment", () => {
  it('needs the addresses of the store and the queue', () => {
    expect(() => readEnvironment(environmentSchema, {})).toThrow(/DATABASE_URL.*REDIS_URL/)
    expect(
      readEnvironment(environmentSchema, { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c' })
    ).toMatchObject({ RUNNER_HEALTH_PORT: 3002, RUNNER_GROUP: DEFAULT_RUNNER_GROUP })
  })

  it('takes the runner group from its environment, and refuses a name that would break the names of the queues', () => {
    const base = { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c' }

    expect(readEnvironment(environmentSchema, { ...base, RUNNER_GROUP: 'proxy-2' })).toMatchObject({
      RUNNER_GROUP: 'proxy-2'
    })
    expect(() => readEnvironment(environmentSchema, { ...base, RUNNER_GROUP: 'a.b' })).toThrow(/RUNNER_GROUP/)
  })

  it("takes each stage's number of jobs at once, four unless set, and refuses none or too many", () => {
    const base = { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c' }

    expect(stageConcurrencyOf(readEnvironment(environmentSchema, { ...base, RUNNER_SEARCH_CONCURRENCY: '7' }))).toEqual(
      { runs: 4, search: 7, writing: 4, publishing: 4 }
    )
    for (const value of ['0', '17']) {
      expect(() => readEnvironment(environmentSchema, { ...base, RUNNER_WRITING_CONCURRENCY: value })).toThrow(
        /RUNNER_WRITING_CONCURRENCY/
      )
    }
  })
})
