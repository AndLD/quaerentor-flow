import { isIPv6 } from 'node:net'
import type { Clock } from '@quaerentor/kernel'

/** The token of `SignUpLimits` among the providers. */
export const SIGN_UP_LIMITS = Symbol('SignUpLimits')

/** The token of the limits' numbers among the providers of the API. */
export const SIGN_UP_LIMIT_SETTINGS = Symbol('SignUpLimitSettings')

/** The length of a window of the count (I-153). */
export const SIGN_UP_WINDOW_MS = 3_600_000

/** How many sign-ups a window lets through for one network address and for one email. */
export interface SignUpLimitSettings {
  readonly perAddress: number
  readonly perEmail: number
}

/**
 * The numbers when the deployment sets none: an address may ask 20 an hour (an office or a school still gets many), an email 5 (a few
 * mistyped passwords, not a script).
 */
export const DEFAULT_SIGN_UP_LIMITS: SignUpLimitSettings = { perAddress: 20, perEmail: 5 }

/** How long a window is kept after it began, so that the table stays small. */
export const REQUEST_COUNTS_KEPT_MS = 24 * 3_600_000

/** Where the counts of the requests are kept, by the keyed hash of what is limited. */
export interface RequestCounts {
  /** Adds one to the count of the key in the window that began at `windowStart`, and returns the count now. */
  add(key: string, windowStart: Date): Promise<number>
  /** Deletes the windows that began before `before`. */
  deleteBefore(before: Date): Promise<void>
}

/** The keyed hash of a value: no address and no email is kept. */
export type HashValue = (value: string) => string

const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i

/**
 * The address that is counted: an IPv4 address as it is (also when it comes mapped in an IPv6 one, as a socket gives it), and an IPv6 one by its
 * /64 network, the smallest block that one subscriber holds, so that a client does not get a new address by changing the end of its own.
 */
export function limitedAddress(address: string): string {
  const trimmed = address.trim().toLowerCase()
  const mapped = MAPPED_IPV4.exec(trimmed)
  if (mapped?.[1] !== undefined) return mapped[1]
  if (!isIPv6(trimmed)) return trimmed
  const [head = '', tail] = trimmed.split('::')
  const first = head === '' ? [] : head.split(':')
  const last = tail === undefined || tail === '' ? [] : tail.split(':')
  const groups =
    tail === undefined ? first : [...first, ...Array<string>(8 - first.length - last.length).fill('0'), ...last]
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`
}

/**
 * The limit of its own on the sign-up (I-153), beside the identity provider's: a count per address and per email in windows of an hour. A
 * request that is refused for its address is not counted for its email.
 */
export class SignUpLimits {
  constructor(
    private readonly counts: RequestCounts,
    private readonly hash: HashValue,
    private readonly clock: Clock,
    private readonly settings: SignUpLimitSettings = DEFAULT_SIGN_UP_LIMITS
  ) {}

  /** Counts a request and says whether it may go on; an address that is not known (none) is limited by its email alone. */
  async allows(address: string | undefined, email: string): Promise<boolean> {
    const at = this.clock.now().getTime()
    const windowStart = new Date(at - (at % SIGN_UP_WINDOW_MS))
    if (
      address !== undefined &&
      (await this.counts.add(this.hash(`sign-up-address:${limitedAddress(address)}`), windowStart)) >
        this.settings.perAddress
    ) {
      return false
    }
    const normalized = email.trim().toLowerCase()
    return (await this.counts.add(this.hash(`sign-up-email:${normalized}`), windowStart)) <= this.settings.perEmail
  }
}
