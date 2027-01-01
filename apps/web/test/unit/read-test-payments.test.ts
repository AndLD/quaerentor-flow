/**
 * @jest-environment node
 */
import { readTestPayments } from '../../src/lib/admin/read-admin'

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: 'abc' }) })
}))

jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('uk') }))

jest.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('the page of test payments, asked of the API on the server (task 17.15)', () => {
  it('is what the API answers for the signed-in admin, and an error when it answers none', async () => {
    const page = {
      store: false,
      plan: 'free',
      planAfterTest: 'free',
      lowerAfterTest: [],
      offers: [],
      subscription: null,
      trialEndsAt: null,
      events: []
    }
    globalThis.fetch = ((input: Request) =>
      Promise.resolve(
        new URL(input.url).pathname === '/api/admin/billing/test' ? answer(200, page) : answer(500, {})
      )) as typeof fetch
    expect(await readTestPayments()).toEqual(page)

    globalThis.fetch = (() => Promise.resolve(answer(500, { code: 'request_refused', message: 'no' }))) as typeof fetch
    await expect(readTestPayments()).rejects.toThrow()
  })
})
