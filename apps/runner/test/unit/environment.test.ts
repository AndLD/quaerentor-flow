import { DEFAULT_RUNNER_GROUP, readEnvironment } from '@quaerentor/kernel'
import { environmentSchema, runSettingsOfRunner, serviceBotOf, stageConcurrencyOf } from '../../src/environment.js'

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

  it("takes each stage's number of jobs at once, four unless set (the search stage's 24), and refuses none or too many", () => {
    const base = { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c' }

    expect(stageConcurrencyOf(readEnvironment(environmentSchema, { ...base, RUNNER_SEARCH_CONCURRENCY: '7' }))).toEqual(
      { runs: 4, search: 7, writing: 4, publishing: 4 }
    )
    expect(stageConcurrencyOf(readEnvironment(environmentSchema, base))).toEqual({
      runs: 4,
      search: 24,
      writing: 4,
      publishing: 4
    })
    expect(() => readEnvironment(environmentSchema, { ...base, RUNNER_SEARCH_CONCURRENCY: '65' })).toThrow(
      /RUNNER_SEARCH_CONCURRENCY/
    )
    for (const value of ['0', '17']) {
      expect(() => readEnvironment(environmentSchema, { ...base, RUNNER_WRITING_CONCURRENCY: value })).toThrow(
        /RUNNER_WRITING_CONCURRENCY/
      )
    }
  })
})

describe("the runner's clean-up of the old candidate records (I-116)", () => {
  const ageOf = (more: Record<string, string>): number | undefined =>
    runSettingsOfRunner(
      readEnvironment(environmentSchema, { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c', ...more })
    ).candidatesCleanupDays

  it('is off unless the switch is on, whatever the age says', () => {
    expect(ageOf({})).toBeUndefined()
    expect(ageOf({ CANDIDATES_CLEANUP_DAYS: '10' })).toBeUndefined()
    expect(ageOf({ CANDIDATES_CLEANUP_ENABLED: 'false' })).toBeUndefined()
  })

  it('deletes past 30 days when it is switched on, or past the age that is set', () => {
    expect(ageOf({ CANDIDATES_CLEANUP_ENABLED: 'true' })).toBe(30)
    expect(ageOf({ CANDIDATES_CLEANUP_ENABLED: 'true', CANDIDATES_CLEANUP_DAYS: '10' })).toBe(10)
  })

  it('refuses a switch that is not true or false, and an age that is not a whole number of days', () => {
    expect(() => ageOf({ CANDIDATES_CLEANUP_ENABLED: 'yes' })).toThrow(/CANDIDATES_CLEANUP_ENABLED/)
    expect(() => ageOf({ CANDIDATES_CLEANUP_DAYS: '0' })).toThrow(/CANDIDATES_CLEANUP_DAYS/)
  })
})

describe("the service's Telegram bot of a runner", () => {
  const of = (more: Record<string, string>): boolean =>
    serviceBotOf(
      environmentSchema.parse({ DATABASE_URL: 'postgresql://x@localhost/x', REDIS_URL: 'redis://localhost', ...more })
    ).polls

  it('is polled by a runner of the default group, unless the environment says otherwise', () => {
    expect(of({})).toBe(true)
    expect(of({ RUNNER_GROUP: 'proxy' })).toBe(false)
    expect(of({ RUNNER_GROUP: 'proxy', SERVICE_TELEGRAM_POLL: 'on' })).toBe(true)
    expect(of({ SERVICE_TELEGRAM_POLL: 'off' })).toBe(false)
  })

  describe('gives a reader the address of support (18.8)', () => {
    const contactOf = (more: Record<string, string>): string =>
      serviceBotOf(
        environmentSchema.parse({ DATABASE_URL: 'postgresql://x@localhost/x', REDIS_URL: 'redis://localhost', ...more })
      ).contact

    it('the setting of its own where there is one', () => {
      expect(contactOf({ SUPPORT_EMAIL: 'support@example.test', LEGAL_CONTACT_EMAIL: 'owner@example.test' })).toBe(
        'support@example.test'
      )
    })

    it('the contact of the legal pages where it is not set, and none where neither is', () => {
      expect(contactOf({ LEGAL_CONTACT_EMAIL: 'owner@example.test' })).toBe('owner@example.test')
      expect(contactOf({})).toBe('')
    })
  })
})
