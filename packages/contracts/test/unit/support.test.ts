import {
  CLOSED_REPORT_STATUSES,
  incidentCleanupSchema,
  incidentSeveritySchema,
  REPORT_STATUS,
  reportKindSchema,
  supportQueue
} from '../../src/index.js'

const USER = '5f0e8c1e-2b1d-4c61-9d0a-6f7e1c2b3a4d'
const AT = '2027-01-02T10:00:00.000Z'

describe('the names of a report (task 18.1)', () => {
  it('takes the four kinds of the form and nothing else', () => {
    expect(['problem', 'idea', 'payment', 'question'].map((kind) => reportKindSchema.safeParse(kind).success)).toEqual([
      true,
      true,
      true,
      true
    ])
    expect(reportKindSchema.safeParse('complaint').success).toBe(false)
  })

  it('counts resolved and won\u2019t fix as closed, and nothing else', () => {
    expect(CLOSED_REPORT_STATUSES).toEqual([REPORT_STATUS.Resolved, REPORT_STATUS.WontFix])
  })
})

describe('the names of an incident (task 18.1)', () => {
  it('takes the four severities and nothing else', () => {
    expect(incidentSeveritySchema.options).toEqual(['critical', 'high', 'medium', 'low'])
    expect(incidentSeveritySchema.safeParse('urgent').success).toBe(false)
  })

  it('takes a clean-up with at least one day', () => {
    expect(incidentCleanupSchema.safeParse({ enabled: false, days: 90 }).success).toBe(true)
    expect(incidentCleanupSchema.safeParse({ enabled: true, days: 0 }).success).toBe(false)
  })
})

describe('the queue of the support (task 18.1)', () => {
  it('reads a failure that a module told of, with its time', () => {
    const job = supportQueue.parse({
      task: 'record',
      signal: { source: 'stage', kind: 'SearchFailed', place: 'search', userId: USER, at: AT }
    })

    expect(job).toEqual({
      task: 'record',
      signal: { source: 'stage', kind: 'SearchFailed', place: 'search', userId: USER, at: new Date(AT) }
    })
  })

  it('takes the pattern of a route as a place, and refuses a sentence', () => {
    expect(
      supportQueue.parse({
        task: 'record',
        signal: { source: 'request', kind: 'Http500', place: '/bots/{id}/runs', at: AT }
      })
    ).toMatchObject({
      signal: { place: '/bots/{id}/runs' }
    })
    expect(() =>
      supportQueue.parse({
        task: 'record',
        signal: { source: 'request', kind: 'my key is abc', place: '/bots', at: AT }
      })
    ).toThrow()
  })

  it('takes the sweep, and refuses an unknown source, an empty place or a word more', () => {
    expect(supportQueue.parse({ task: 'sweep' })).toEqual({ task: 'sweep' })
    expect(() =>
      supportQueue.parse({ task: 'record', signal: { source: 'mail', kind: 'x', place: 'y', at: AT } })
    ).toThrow()
    expect(() =>
      supportQueue.parse({ task: 'record', signal: { source: 'run', kind: 'x', place: '', at: AT } })
    ).toThrow()
    expect(() => supportQueue.parse({ task: 'sweep', text: 'a user wrote this' })).toThrow()
  })
})
