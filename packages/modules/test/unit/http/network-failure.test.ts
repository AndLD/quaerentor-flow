import { networkCodeOf, networkFailureOf } from '../../../src/http/index.js'

const withCause = (message: string, cause: unknown): Error => Object.assign(new TypeError(message), { cause })
const named = (name: string, code: string, message = `read ${code} http://example.org/bot123:token/getMe`): Error =>
  Object.assign(new Error(message), { name, code })

describe('what a failed fetch is told by', () => {
  it('names the error under it and its code, never its text', () => {
    const error = withCause('fetch failed', named('SocketError', 'UND_ERR_SOCKET'))

    expect(networkFailureOf(error)).toBe('SocketError UND_ERR_SOCKET')
    expect(networkCodeOf(error)).toBe('UND_ERR_SOCKET')
  })

  it('tells the code alone of a plain error, and finds it deeper under the causes', () => {
    expect(networkFailureOf(withCause('fetch failed', named('Error', 'ECONNRESET')))).toBe('ECONNRESET')
    expect(networkFailureOf(withCause('a', withCause('b', named('Error', 'ETIMEDOUT'))))).toBe('ETIMEDOUT')
  })

  it('tells the name of an error with no code, as the timeout’s', () => {
    expect(networkFailureOf(new DOMException('timed out', 'TimeoutError'))).toBe('TimeoutError')
    expect(networkFailureOf(withCause('fetch failed', undefined))).toBe('TypeError')
    expect(networkCodeOf(new DOMException('stopped', 'AbortError'))).toBeUndefined()
  })

  it('tells nothing that is not a code or a name, and gives up past a few causes', () => {
    const odd = withCause(
      'x',
      Object.assign(new Error('x'), { name: 'a name with http://x/bot1:t', code: 'not a code' })
    )

    expect(networkFailureOf(odd)).toBe('TypeError')
    expect(networkFailureOf('text with the token')).toBe('unknown')
    expect(networkCodeOf(null)).toBeUndefined()
    expect(networkFailureOf(withCause('1', withCause('2', withCause('3', named('Error', 'ECONNRESET')))))).toBe(
      'TypeError'
    )
  })
})
