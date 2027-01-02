import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  SetMetadata,
  UseGuards
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { type Clock, limitedAddress } from '@quaerentor/kernel'
import { z } from 'zod'
import { addressOf, type AddressedRequest } from './request-address.js'
import { PROXIES_IN_FRONT, PROXY_TRUST, type ProxyTrust } from './proxy-trust.js'

/** The injection token of the `AddressLimit` of the API's open routes. */
export const ADDRESS_LIMIT = Symbol('AddressLimit')

/** How many requests one address may make in the window of a minute (I-198). */
export interface AddressLimitSettings {
  /** The openings of a page: the search of the library and the page of a bot. */
  readonly pagesPerMinute: number
  /** Every request to the open routes of the library, the pages and the pictures and the runs of a bot among them. */
  readonly requestsPerMinute: number
  /** The sendings of an open form, such as the contact form of the plan "Contact sales" (17.10): each keeps something, so the number is small. */
  readonly submissionsPerMinute?: number
}

/** Far above what a person does; people of one mobile network may share an address. */
export const DEFAULT_ADDRESS_LIMITS: AddressLimitSettings = { pagesPerMinute: 120, requestsPerMinute: 600 }

/** How many times one address may send an open form in a minute when nothing else is set (17.10). */
export const DEFAULT_SUBMISSIONS_PER_MINUTE = 3

export const ADDRESS_LIMIT_WINDOW_MS = 60_000

/** The most addresses the limit remembers at once; the one that has been there longest is forgotten first, so the memory stays bounded. */
export const MAX_ADDRESSES = 10_000

/** What a route is counted as: an opening of a page also counts as a request. */
export const LIMIT_KIND = {
  Page: 'page',
  Request: 'request',
  /** The sending of an open form: it also counts as a request. */
  Submission: 'submission'
} as const
export type LimitKind = (typeof LIMIT_KIND)[keyof typeof LIMIT_KIND]

/** The limits of the open routes of the library (I-198), all with defaults, so none has to be set. */
export const addressLimitEnvironment = {
  /** The most openings of the library's pages (its search and the page of a bot) one network address may make in a minute. */
  LIBRARY_PAGES_PER_MINUTE: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .default(DEFAULT_ADDRESS_LIMITS.pagesPerMinute),
  /** The most requests of any kind to the open routes of the library one network address may make in a minute. */
  LIBRARY_REQUESTS_PER_MINUTE: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .default(DEFAULT_ADDRESS_LIMITS.requestsPerMinute),
  /** The most sendings of an open form (the contact form of the plan "Contact sales") one network address may make in a minute. */
  PUBLIC_FORMS_PER_MINUTE: z.coerce.number().int().positive().max(1_000_000).default(DEFAULT_SUBMISSIONS_PER_MINUTE)
}

/** The numbers of the limits, from an environment that was checked by `addressLimitEnvironment`. */
export function addressLimitsOf(environment: {
  readonly LIBRARY_PAGES_PER_MINUTE: number
  readonly LIBRARY_REQUESTS_PER_MINUTE: number
  readonly PUBLIC_FORMS_PER_MINUTE?: number
}): AddressLimitSettings {
  return {
    pagesPerMinute: environment.LIBRARY_PAGES_PER_MINUTE,
    requestsPerMinute: environment.LIBRARY_REQUESTS_PER_MINUTE,
    submissionsPerMinute: environment.PUBLIC_FORMS_PER_MINUTE ?? DEFAULT_SUBMISSIONS_PER_MINUTE
  }
}

/** The times of the requests that count in a window, per address, in the process's memory. */
class Window {
  private readonly seen = new Map<string, number[]>()

  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  /** The milliseconds until the address may ask again, or 0 when it may now. Nothing is counted. */
  waitOf(key: string, now: number): number {
    const times = this.timesOf(key, now)
    const oldest = times[0]
    return times.length < this.limit || oldest === undefined ? 0 : oldest + this.windowMs - now
  }

  /** Counts a request of the address. */
  count(key: string, now: number): void {
    const times = this.timesOf(key, now)
    times.push(now)
    this.seen.delete(key)
    this.seen.set(key, times)
    if (this.seen.size > MAX_ADDRESSES) {
      const [oldest] = this.seen.keys()
      if (oldest !== undefined) this.seen.delete(oldest)
    }
  }

  private timesOf(key: string, now: number): number[] {
    const since = now - this.windowMs
    return (this.seen.get(key) ?? []).filter((at) => at > since)
  }
}

/**
 * How often one network address may open the open routes of the library (I-198): at most `pagesPerMinute` openings of pages and at most
 * `requestsPerMinute` requests of any kind in a sliding window of a minute, counted by the address (an IPv6 one by its network of 64 bits)
 * in this process's memory. Nothing is stored: a restart forgets the count, with several processes each has its own, and only the most
 * recent `MAX_ADDRESSES` addresses are remembered, so the memory is bounded. A request that is refused is not counted.
 */
export class AddressLimit {
  private readonly pages: Window
  private readonly requests: Window
  private readonly submissions: Window

  constructor(
    private readonly clock: Clock,
    settings: AddressLimitSettings = DEFAULT_ADDRESS_LIMITS
  ) {
    this.pages = new Window(settings.pagesPerMinute, ADDRESS_LIMIT_WINDOW_MS)
    this.requests = new Window(settings.requestsPerMinute, ADDRESS_LIMIT_WINDOW_MS)
    this.submissions = new Window(
      settings.submissionsPerMinute ?? DEFAULT_SUBMISSIONS_PER_MINUTE,
      ADDRESS_LIMIT_WINDOW_MS
    )
  }

  /**
   * Counts a request of the address and gives the seconds it must wait, or nothing when it may go on. A request with no known address is
   * counted with the others of its kind, so it is no way round the limit.
   */
  admit(address: string | undefined, kind: LimitKind): number | undefined {
    const key = address === undefined ? '' : limitedAddress(address)
    const now = this.clock.now().getTime()
    const wait = Math.max(
      this.requests.waitOf(key, now),
      kind === LIMIT_KIND.Page ? this.pages.waitOf(key, now) : 0,
      kind === LIMIT_KIND.Submission ? this.submissions.waitOf(key, now) : 0
    )
    if (wait > 0) return Math.max(1, Math.ceil(wait / 1000))
    this.requests.count(key, now)
    if (kind === LIMIT_KIND.Page) this.pages.count(key, now)
    if (kind === LIMIT_KIND.Submission) this.submissions.count(key, now)
    return undefined
  }
}

const KIND_KEY = 'address-limit-kind'

/** The guard of the routes marked `@LimitedByAddress`: 429 with `Retry-After` for an address that asks too often. */
@Injectable()
export class AddressLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() @Inject(ADDRESS_LIMIT) private readonly limit?: AddressLimit,
    @Optional() @Inject(PROXY_TRUST) private readonly proxies: ProxyTrust = PROXIES_IN_FRONT
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const kind = this.reflector.get<LimitKind | undefined>(KIND_KEY, context.getHandler())
    if (context.getType() !== 'http' || this.limit === undefined || kind === undefined) return true
    const http = context.switchToHttp()
    const wait = this.limit.admit(addressOf(http.getRequest<AddressedRequest>(), this.proxies), kind)
    if (wait === undefined) return true
    http.getResponse<{ setHeader(name: string, value: string): void }>().setHeader('Retry-After', String(wait))
    throw new HttpException(
      { code: API_ERROR_CODE.TooManyAttempts, message: 'Too many requests from this address: wait a moment' },
      HttpStatus.TOO_MANY_REQUESTS
    )
  }
}

/** Limits how often one network address may call the route (I-198), by the kind of the route. */
export const LimitedByAddress = (kind: LimitKind): MethodDecorator & ClassDecorator =>
  applyDecorators(SetMetadata(KIND_KEY, kind), UseGuards(AddressLimitGuard))
