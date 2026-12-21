import { describeError } from '../../src/index.js'

const coded = (message: string, code: string, extra: object = {}): Error =>
  Object.assign(new Error(message), { code, ...extra })

const storeError = (message: string, extra: object): Error =>
  Object.assign(new Error(message), { name: 'PrismaClientKnownRequestError', ...extra })

describe('describeError', () => {
  it('keeps the message of an error without a code, and a value that is not an error as a text', () => {
    expect(describeError(new Error('the feed did not answer'))).toBe('the feed did not answer')
    expect(describeError('refused')).toBe('refused')
  })

  it('prints the code of an error with an empty message', () => {
    expect(describeError(coded('', 'ECONNREFUSED'))).toBe('Error (ECONNREFUSED)')
  })

  it('names the codes of the errors that one gathers, and of its causes, once', () => {
    const gathered = new AggregateError([coded('at 10.0.0.1', 'ECONNREFUSED'), coded('at ::1', 'EHOSTUNREACH')], '')
    const wrapped = new Error('fetch failed', { cause: coded('getaddrinfo', 'ENOTFOUND') })

    expect(describeError(gathered)).toBe('AggregateError (ECONNREFUSED, EHOSTUNREACH)')
    expect(describeError(wrapped)).toBe('fetch failed (ENOTFOUND)')
    expect(describeError(coded('read ECONNRESET', 'ECONNRESET'))).toBe('read ECONNRESET')
  })

  it('stops at a chain of causes that holds itself', () => {
    const looped = coded('again', 'ELOOP')
    looped.cause = looped

    expect(describeError(looped)).toBe('again (ELOOP)')
  })

  it('tells the query and the code of a store that was not reached, never its address', () => {
    const empty = storeError('\nInvalid `prisma.user.count()` invocation:\n\n\n', { code: 'ECONNREFUSED' })
    const named = storeError(
      "\nInvalid `prisma.user.count()` invocation:\n\n\nCan't reach database server at store.example:5432",
      { code: 'P1001', meta: { driverAdapterError: { cause: { kind: 'DatabaseNotReachable' } } } }
    )

    expect(describeError(empty)).toBe('the store failed at prisma.user.count (ECONNREFUSED)')
    expect(describeError(named)).toBe('the store failed at prisma.user.count (P1001, DatabaseNotReachable)')
    expect(describeError(storeError('', { errorCode: 'P1000' }))).toBe('the store failed (P1000)')
  })

  it('keeps what the store said of a query, without any address in it', () => {
    expect(describeError(storeError('Unique constraint failed on the fields: (`email`)', { code: 'P2002' }))).toBe(
      'Unique constraint failed on the fields: (`email`) (P2002)'
    )
    expect(describeError(storeError('bad address postgresql://user:password@store.example/db', {}))).toBe(
      'bad address <address>'
    )
    expect(describeError(storeError(' ', {}))).toBe('PrismaClientKnownRequestError')
  })
})
