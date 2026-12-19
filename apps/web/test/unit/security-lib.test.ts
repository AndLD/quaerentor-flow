/**
 * @jest-environment node
 */
import { authenticatorUriOf, groupedSecret } from '../../src/lib/security/authenticator-uri'
import { deviceNameOf } from '../../src/lib/security/device-name'
import { hasPassword, readSecurity } from '../../src/lib/security/read-security'

jest.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: () => ({ value: 'abc' }) }) }))
jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('uk') }))
jest.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

describe('what an authenticator app is given', () => {
  it('names the service and the account, both escaped, with the secret', () => {
    expect(authenticatorUriOf({ service: 'Quaerentor Flow', email: 'ann+1@example.com', secret: 'ABC' })).toBe(
      'otpauth://totp/Quaerentor%20Flow:ann%2B1%40example.com?secret=ABC&issuer=Quaerentor%20Flow'
    )
  })

  it('shows the secret in groups of four', () => {
    expect(groupedSecret('ABCDEFGHIJ')).toBe('ABCD EFGH IJ')
    expect(groupedSecret('')).toBe('')
  })
})

describe('the name of a device', () => {
  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0',
      'Edge, Windows'
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15',
      'Safari, macOS'
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile Safari/604.1',
      'Chrome, iPhone'
    ],
    [
      'Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36',
      'Chrome, Android'
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox, Linux'],
    ['Firefox/140.0', 'Firefox'],
    ['node', null],
    ['', null]
  ])('of %s is %s', (userAgent, name) => {
    expect(deviceNameOf(userAgent)).toBe(name)
  })
})

describe('the security of the account, asked of the API on the server', () => {
  const ways = {
    password: false,
    passwordAllowed: false,
    google: { available: true, linked: true },
    authenticator: false
  }
  const answering = (answers: Record<string, [number, unknown]>): void => {
    globalThis.fetch = ((input: Request) => {
      const [status, body] = answers[new URL(input.url).pathname] ?? [
        503,
        { code: 'identity_unavailable', message: '' }
      ]
      return Promise.resolve(
        new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
      )
    }) as typeof fetch
  }

  it('is the ways to sign in and the sessions, and throws without either', async () => {
    answering({ '/api/account/security': [200, ways], '/api/account/sessions': [200, { sessions: [] }] })
    expect(await readSecurity()).toEqual({ ways, sessions: [] })

    answering({ '/api/account/security': [200, ways] })
    await expect(readSecurity()).rejects.toThrow('503 to the question of the sessions')
    answering({ '/api/account/sessions': [200, { sessions: [] }] })
    await expect(readSecurity()).rejects.toThrow('503 to the question of the security')
  })

  it('sends a visitor with no session to the sign-in, and throws the error of a failing API', async () => {
    const unauthenticated: [number, unknown] = [401, { code: 'unauthenticated', message: '' }]
    answering({
      '/api/account': unauthenticated,
      '/api/account/security': unauthenticated,
      '/api/account/sessions': unauthenticated
    })
    await expect(readSecurity()).rejects.toThrow('REDIRECT /uk/sign-in?next=%2Fapp')

    answering({ '/api/account/security': [500, {}], '/api/account/sessions': [500, {}] })
    await expect(readSecurity()).rejects.toThrow('500 to the question of')
  })

  it('tells whether there is a password to change, and takes it for granted when the API does not say', async () => {
    answering({ '/api/account/security': [200, ways] })
    expect(await hasPassword()).toBe(false)
    answering({})
    expect(await hasPassword()).toBe(true)
  })
})
