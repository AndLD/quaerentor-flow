import type { ExecutionContext } from '@nestjs/common'
import { HttpException, HttpStatus } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import {
  AddressLimit,
  AddressLimitGuard,
  addressLimitEnvironment,
  addressLimitsOf,
  DEFAULT_ADDRESS_LIMITS,
  DEFAULT_SUBMISSIONS_PER_MINUTE,
  LIMIT_KIND,
  LimitedByAddress,
  type LimitKind,
  MAX_ADDRESSES,
  proxyTrustOf
} from '../../../src/http/index.js'
import { z } from 'zod'

const MINUTE = 60_000

function clockAt(start = Date.parse('2026-12-25T10:00:00Z')): { now: () => Date; move: (ms: number) => void } {
  let at = start
  return {
    now: () => new Date(at),
    move: (ms) => {
      at += ms
    }
  }
}

const asked = (limit: AddressLimit, address: string | undefined, kind: LimitKind, times: number): number[] =>
  Array.from({ length: times }, () => limit.admit(address, kind)).filter((wait): wait is number => wait !== undefined)

describe('the limit of an address on the open routes of the library (I-198)', () => {
  it('lets the pages of a window in up to the count, then asks to wait the time that is left, and counts nothing it refuses', () => {
    const clock = clockAt()
    const limit = new AddressLimit(clock, { pagesPerMinute: 3, requestsPerMinute: 100 })
    expect(asked(limit, '203.0.113.5', LIMIT_KIND.Page, 3)).toEqual([])
    clock.move(10_000)

    expect(limit.admit('203.0.113.5', LIMIT_KIND.Page)).toBe(50)
    clock.move(49_000)
    // A refusal is not counted: the first opening leaves the window after its minute, whatever was asked meanwhile
    expect(limit.admit('203.0.113.5', LIMIT_KIND.Page)).toBe(1)
    clock.move(1_000)
    expect(limit.admit('203.0.113.5', LIMIT_KIND.Page)).toBeUndefined()
  })

  it('lets an open form be sent a few times a minute by one address, counts each sending as a request too, and counts the others’ own', () => {
    const clock = clockAt()
    const limit = new AddressLimit(clock, { pagesPerMinute: 100, requestsPerMinute: 4, submissionsPerMinute: 2 })

    expect(asked(limit, '203.0.113.5', LIMIT_KIND.Submission, 2)).toEqual([])
    expect(limit.admit('203.0.113.5', LIMIT_KIND.Submission)).toBe(60)
    expect(limit.admit('203.0.113.6', LIMIT_KIND.Submission)).toBeUndefined()
    // The two sendings were requests too: two more fill the four of the window, whatever their kind
    expect(asked(limit, '203.0.113.5', LIMIT_KIND.Request, 2)).toEqual([])
    expect(limit.admit('203.0.113.5', LIMIT_KIND.Request)).toBe(60)
    clock.move(MINUTE)
    expect(limit.admit('203.0.113.5', LIMIT_KIND.Submission)).toBeUndefined()
  })

  it('lets a form be sent three times a minute when no other number is set, and reads the environment without the form’s number', () => {
    const limit = new AddressLimit(clockAt(), { pagesPerMinute: 100, requestsPerMinute: 100 })

    expect(asked(limit, '203.0.113.5', LIMIT_KIND.Submission, 3)).toEqual([])
    expect(limit.admit('203.0.113.5', LIMIT_KIND.Submission)).toBe(60)
    expect(addressLimitsOf({ LIBRARY_PAGES_PER_MINUTE: 5, LIBRARY_REQUESTS_PER_MINUTE: 9 })).toEqual({
      pagesPerMinute: 5,
      requestsPerMinute: 9,
      submissionsPerMinute: DEFAULT_SUBMISSIONS_PER_MINUTE
    })
  })

  it('slides: the openings count for a minute each, and a minute later all of them are forgotten', () => {
    const clock = clockAt()
    const limit = new AddressLimit(clock, { pagesPerMinute: 2, requestsPerMinute: 100 })
    expect(limit.admit('198.51.100.1', LIMIT_KIND.Page)).toBeUndefined()
    clock.move(30_000)
    expect(limit.admit('198.51.100.1', LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit('198.51.100.1', LIMIT_KIND.Page)).toBe(30)
    clock.move(30_000)
    expect(limit.admit('198.51.100.1', LIMIT_KIND.Page)).toBeUndefined()
    clock.move(MINUTE)
    expect(asked(limit, '198.51.100.1', LIMIT_KIND.Page, 2)).toEqual([])
  })

  it('counts each address by itself', () => {
    const limit = new AddressLimit(clockAt(), { pagesPerMinute: 2, requestsPerMinute: 100 })
    expect(asked(limit, '203.0.113.1', LIMIT_KIND.Page, 5)).toHaveLength(3)
    expect(asked(limit, '203.0.113.2', LIMIT_KIND.Page, 2)).toEqual([])
    expect(asked(limit, '203.0.113.2', LIMIT_KIND.Page, 1)).toHaveLength(1)
  })

  it('counts the requests of any kind beside the pages: a page is a request too, a picture is no page', () => {
    const limit = new AddressLimit(clockAt(), { pagesPerMinute: 2, requestsPerMinute: 5 })
    expect(asked(limit, '203.0.113.1', LIMIT_KIND.Request, 3)).toEqual([])
    // Two pages fit their count, but the pages are requests, so the fifth request of the minute is the last
    expect(asked(limit, '203.0.113.1', LIMIT_KIND.Page, 2)).toEqual([])
    expect(asked(limit, '203.0.113.1', LIMIT_KIND.Request, 1)).toHaveLength(1)
    // A picture asked past the pages' count is no page, and a page past it is refused though the requests have room
    const other = new AddressLimit(clockAt(), { pagesPerMinute: 1, requestsPerMinute: 50 })
    expect(asked(other, '203.0.113.1', LIMIT_KIND.Page, 1)).toEqual([])
    expect(asked(other, '203.0.113.1', LIMIT_KIND.Request, 10)).toEqual([])
    expect(asked(other, '203.0.113.1', LIMIT_KIND.Page, 1)).toHaveLength(1)
  })

  it('counts an IPv6 address by its network of 64 bits, and a mapped IPv4 one as the IPv4 address', () => {
    const limit = new AddressLimit(clockAt(), { pagesPerMinute: 2, requestsPerMinute: 100 })
    expect(limit.admit('2001:db8:1:2:aaaa::1', LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit('2001:db8:1:2:bbbb::2', LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit('2001:db8:1:2::ffff', LIMIT_KIND.Page)).toBeDefined()
    expect(limit.admit('2001:db8:1:3::1', LIMIT_KIND.Page)).toBeUndefined()

    expect(limit.admit('::ffff:203.0.113.9', LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit('203.0.113.9', LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit('::ffff:203.0.113.9', LIMIT_KIND.Page)).toBeDefined()
  })

  it('counts the requests that name no address together, so that none is a way round', () => {
    const limit = new AddressLimit(clockAt(), { pagesPerMinute: 2, requestsPerMinute: 100 })
    expect(asked(limit, undefined, LIMIT_KIND.Page, 3)).toHaveLength(1)
  })

  it('remembers a bounded number of addresses, forgetting the one that asked longest ago', () => {
    const limit = new AddressLimit(clockAt(), { pagesPerMinute: 1, requestsPerMinute: 100 })
    const address = (index: number): string =>
      `10.${String(index >> 16)}.${String((index >> 8) & 255)}.${String(index & 255)}`
    expect(limit.admit(address(0), LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit(address(0), LIMIT_KIND.Page)).toBeDefined()
    for (let index = 1; index <= MAX_ADDRESSES; index++) limit.admit(address(index), LIMIT_KIND.Page)

    // The first address went out with the count: it is let in again, while the newest is still counted
    expect(limit.admit(address(0), LIMIT_KIND.Page)).toBeUndefined()
    expect(limit.admit(address(MAX_ADDRESSES), LIMIT_KIND.Page)).toBeDefined()
  })

  it('has settings with defaults of 120 pages and 600 requests, which the environment may change', () => {
    const schema = z.object(addressLimitEnvironment)
    expect(addressLimitsOf(schema.parse({}))).toEqual({
      ...DEFAULT_ADDRESS_LIMITS,
      submissionsPerMinute: DEFAULT_SUBMISSIONS_PER_MINUTE
    })
    expect(DEFAULT_ADDRESS_LIMITS).toEqual({ pagesPerMinute: 120, requestsPerMinute: 600 })
    expect(
      addressLimitsOf(
        schema.parse({
          LIBRARY_PAGES_PER_MINUTE: '10',
          LIBRARY_REQUESTS_PER_MINUTE: '40',
          PUBLIC_FORMS_PER_MINUTE: '2'
        })
      )
    ).toEqual({
      pagesPerMinute: 10,
      requestsPerMinute: 40,
      submissionsPerMinute: 2
    })
    expect(() => schema.parse({ LIBRARY_PAGES_PER_MINUTE: '0' })).toThrow(/LIBRARY_PAGES_PER_MINUTE/)
  })
})

class Routes {
  @LimitedByAddress(LIMIT_KIND.Page)
  page(): void {}

  @LimitedByAddress(LIMIT_KIND.Request)
  picture(): void {}

  unlimited(): void {}
}

function contextOf(
  handler: keyof Routes,
  forwarded: string | undefined,
  remoteAddress: string
): { context: ExecutionContext; headers: Record<string, string> } {
  const headers: Record<string, string> = {}
  const context = {
    getType: () => 'http',
    getHandler: () => Object.getOwnPropertyDescriptor(Routes.prototype, handler)?.value as unknown,
    switchToHttp: () => ({
      getRequest: () => ({ headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress } }),
      getResponse: () => ({
        setHeader: (name: string, value: string) => {
          headers[name] = value
        }
      })
    })
  } as unknown as ExecutionContext
  return { context, headers }
}

const guardOf = (limit: AddressLimit | undefined, trust?: Parameters<typeof proxyTrustOf>[0]): AddressLimitGuard =>
  new AddressLimitGuard(new Reflector(), limit, trust === undefined ? undefined : proxyTrustOf(trust))

describe('the guard of the open routes (I-198)', () => {
  it('answers 429 too_many_attempts with Retry-After past the count, and lets a route that is not marked through', () => {
    const guard = guardOf(new AddressLimit(clockAt(), { pagesPerMinute: 1, requestsPerMinute: 100 }))
    expect(guard.canActivate(contextOf('page', '203.0.113.5', '172.18.0.2').context)).toBe(true)

    const refused = contextOf('page', '203.0.113.5', '172.18.0.2')
    let error: unknown
    try {
      guard.canActivate(refused.context)
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(HttpException)
    expect((error as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS)
    expect((error as HttpException).getResponse()).toMatchObject({ code: API_ERROR_CODE.TooManyAttempts })
    expect(refused.headers['Retry-After']).toBe('60')

    expect(guard.canActivate(contextOf('unlimited', '203.0.113.5', '172.18.0.2').context)).toBe(true)
    expect(guard.canActivate(contextOf('picture', '203.0.113.5', '172.18.0.2').context)).toBe(true)
  })

  it('counts the visitor that the proxy saw, and never the address a client wrote before it', () => {
    const guard = guardOf(new AddressLimit(clockAt(), { pagesPerMinute: 1, requestsPerMinute: 100 }))
    // The first entries are the client's own word: only the last one, which the proxy wrote, is the address
    expect(guard.canActivate(contextOf('page', '1.1.1.1, 203.0.113.5', '172.18.0.2').context)).toBe(true)
    expect(() => guard.canActivate(contextOf('page', '2.2.2.2, 203.0.113.5', '172.18.0.2').context)).toThrow(
      HttpException
    )
    expect(guard.canActivate(contextOf('page', '3.3.3.3, 203.0.113.6', '172.18.0.2').context)).toBe(true)
  })

  it('takes the visitor of the web application that passes the proxy’s header on, and the web’s own address for none of them', () => {
    const guard = guardOf(new AddressLimit(clockAt(), { pagesPerMinute: 1, requestsPerMinute: 100 }))
    // The web (a private address) asks for two visitors: each is counted by the address the proxy wrote for them
    expect(guard.canActivate(contextOf('page', '203.0.113.7', '172.18.0.9').context)).toBe(true)
    expect(guard.canActivate(contextOf('page', '203.0.113.8', '172.18.0.9').context)).toBe(true)
    expect(() => guard.canActivate(contextOf('page', '203.0.113.7', '172.18.0.9').context)).toThrow(HttpException)
  })

  it('takes no header from a sender that is no trusted proxy: a forged one counts for the sender’s own address', () => {
    const guard = guardOf(new AddressLimit(clockAt(), { pagesPerMinute: 2, requestsPerMinute: 100 }))
    expect(guard.canActivate(contextOf('page', '1.1.1.1', '198.51.100.20').context)).toBe(true)
    expect(guard.canActivate(contextOf('page', '2.2.2.2', '198.51.100.20').context)).toBe(true)
    expect(() => guard.canActivate(contextOf('page', '3.3.3.3', '198.51.100.20').context)).toThrow(HttpException)
  })

  it('counts nothing where no limit is provided', () => {
    const guard = guardOf(undefined)
    for (let index = 0; index < 5; index++) {
      expect(guard.canActivate(contextOf('page', '203.0.113.5', '172.18.0.2').context)).toBe(true)
    }
  })
})
