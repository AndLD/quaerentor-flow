import {
  failureKindOf,
  INCIDENT_SOURCE,
  NO_INCIDENTS,
  OWN_FAULT,
  ownFaultOf,
  SERVICE_DOWN_KIND
} from '../../src/index.js'

const storeError = (code: string): Error =>
  Object.assign(new Error('the query'), { name: 'PrismaClientKnownRequestError', code })

describe('the kind of a failure, as an incident names it (task 18.3)', () => {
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

  it('names the store’s client that could not start so too, and any other error of the store by its class', () => {
    expect(failureKindOf(Object.assign(new Error('x'), { name: 'PrismaClientInitializationError' }))).toBe(
      SERVICE_DOWN_KIND.Database
    )
    expect(failureKindOf(storeError('P2002'))).toBe('PrismaClientKnownRequestError')
    expect(failureKindOf(Object.assign(new Error('x'), { name: 'PrismaClientKnownRequestError', code: 7 }))).toBe(
      'PrismaClientKnownRequestError'
    )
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

describe('the reporter that reports nowhere (task 18.3)', () => {
  it('takes a failure and does nothing with it', () => {
    expect(() => {
      NO_INCIDENTS.report({ source: INCIDENT_SOURCE.Job, kind: 'TypeError', place: 'a-queue', at: new Date() })
    }).not.toThrow()
  })
})
