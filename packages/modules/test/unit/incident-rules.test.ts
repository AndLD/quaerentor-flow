import { INCIDENT_RULES, INCIDENT_SEVERITY } from '@quaerentor/contracts'
import { failureKindOf, INCIDENT_SOURCE, OWN_FAULT, ownFaultOf, SERVICE_DOWN_KIND } from '@quaerentor/kernel'
import {
  cleanedBefore,
  fingerprintOf,
  manyUsersSince,
  quietBefore,
  raisedSeverity,
  reopensAfter,
  SERVICE_DOWN_KINDS,
  severityByRules
} from '../../src/support/application/incident-rules.js'

const at = new Date(Date.UTC(2027, 0, 10, 12, 0))
const facts = { kind: 'TypeError', usersWithinHour: 0, everyBotOfAUser: false, botHit: false }

describe('the fingerprint of an incident (task 18.3)', () => {
  const signal = { source: INCIDENT_SOURCE.Stage, kind: 'SearchFailed', place: 'search' }

  it('is the same for the same source, kind and place, whoever it hit', () => {
    expect(fingerprintOf(signal)).toBe(fingerprintOf({ ...signal }))
    expect(fingerprintOf(signal)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('differs by the source, the kind or the place', () => {
    const one = fingerprintOf(signal)
    expect(fingerprintOf({ ...signal, source: INCIDENT_SOURCE.Run })).not.toBe(one)
    expect(fingerprintOf({ ...signal, kind: 'TypeError' })).not.toBe(one)
    expect(fingerprintOf({ ...signal, place: 'writing' })).not.toBe(one)
  })

  it('does not run one word into the next', () => {
    expect(fingerprintOf({ ...signal, kind: 'a', place: 'bc' })).not.toBe(
      fingerprintOf({ ...signal, kind: 'ab', place: 'c' })
    )
  })
})

describe('the kind of a failure (task 18.3)', () => {
  const storeError = (code: string): Error =>
    Object.assign(new Error('the query'), { name: 'PrismaClientKnownRequestError', code })

  it('is the class of the error, never its message', () => {
    expect(failureKindOf(new TypeError('what a user wrote'))).toBe('TypeError')
    expect(failureKindOf('a thrown text')).toBe('Error')
  })

  it.each(['P1001', 'P1002', 'P1017', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH'])(
    'names a database that cannot be reached (%s)',
    (code) => {
      expect(failureKindOf(storeError(code))).toBe(SERVICE_DOWN_KIND.Database)
    }
  )

  it('names the client that could not start so too, and leaves any other error of the store by its class', () => {
    expect(failureKindOf(Object.assign(new Error('x'), { name: 'PrismaClientInitializationError' }))).toBe(
      SERVICE_DOWN_KIND.Database
    )
    expect(failureKindOf(storeError('P2002'))).toBe('PrismaClientKnownRequestError')
    expect(failureKindOf(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))).toBe('Error')
  })
})

describe('the user’s own fault that an error names (task 18.3)', () => {
  it.each(Object.values(OWN_FAULT))('reads %s from the error’s fault', (fault) => {
    expect(ownFaultOf(Object.assign(new Error('x'), { fault }))).toBe(fault)
  })

  it('reads none from an error with no fault, with one of another word, or from what is no error', () => {
    expect(ownFaultOf(new Error('x'))).toBeUndefined()
    expect(ownFaultOf(Object.assign(new Error('x'), { fault: 'anything' }))).toBeUndefined()
    expect(ownFaultOf('text')).toBeUndefined()
    expect(ownFaultOf(null)).toBeUndefined()
  })
})

describe('the severity by the rules (task 18.3)', () => {
  it('is low for a failure that hit no bot', () => {
    expect(severityByRules(facts)).toBe(INCIDENT_SEVERITY.Low)
  })

  it('is medium for a failure of one bot', () => {
    expect(severityByRules({ ...facts, botHit: true, usersWithinHour: 1 })).toBe(INCIDENT_SEVERITY.Medium)
  })

  it('is high when every bot of a user fails', () => {
    expect(severityByRules({ ...facts, botHit: true, everyBotOfAUser: true })).toBe(INCIDENT_SEVERITY.High)
  })

  it(`is critical when ${String(INCIDENT_RULES.manyUsers)} users or more are hit within the hour, and not with fewer`, () => {
    expect(severityByRules({ ...facts, usersWithinHour: INCIDENT_RULES.manyUsers - 1, botHit: true })).toBe(
      INCIDENT_SEVERITY.Medium
    )
    expect(severityByRules({ ...facts, usersWithinHour: INCIDENT_RULES.manyUsers })).toBe(INCIDENT_SEVERITY.Critical)
  })

  it.each(SERVICE_DOWN_KINDS)('is critical at once when the service is down (%s)', (kind) => {
    expect(severityByRules({ ...facts, kind })).toBe(INCIDENT_SEVERITY.Critical)
  })

  it('is raised by the rules and never lowered by them', () => {
    expect(raisedSeverity(INCIDENT_SEVERITY.Low, INCIDENT_SEVERITY.High, false)).toBe(INCIDENT_SEVERITY.High)
    expect(raisedSeverity(INCIDENT_SEVERITY.High, INCIDENT_SEVERITY.Medium, false)).toBe(INCIDENT_SEVERITY.High)
    expect(raisedSeverity(INCIDENT_SEVERITY.Medium, INCIDENT_SEVERITY.Critical, false)).toBe(INCIDENT_SEVERITY.Critical)
  })

  it('is left as an admin set it by hand', () => {
    expect(raisedSeverity(INCIDENT_SEVERITY.Low, INCIDENT_SEVERITY.Critical, true)).toBe(INCIDENT_SEVERITY.Low)
  })
})

describe('the times of an incident, by a clock of the test (task 18.3)', () => {
  it('counts the many users within the hour', () => {
    expect(manyUsersSince(at)).toEqual(new Date(Date.UTC(2027, 0, 10, 11, 0)))
  })

  it('closes an incident after 24 quiet hours', () => {
    expect(quietBefore(at)).toEqual(new Date(Date.UTC(2027, 0, 9, 12, 0)))
  })

  it('opens a closed incident again within a week of its end', () => {
    expect(reopensAfter(at)).toEqual(new Date(Date.UTC(2027, 0, 3, 12, 0)))
  })

  it('cleans up a closed incident after the days of the clean-up', () => {
    expect(cleanedBefore(at, INCIDENT_RULES.cleanupDays)).toEqual(new Date(Date.UTC(2026, 9, 12, 12, 0)))
    expect(cleanedBefore(at, 1)).toEqual(new Date(Date.UTC(2027, 0, 9, 12, 0)))
  })
})
