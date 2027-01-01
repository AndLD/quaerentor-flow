import {
  type AdminPromoCode,
  type AdminPromoCodes,
  type ChangePromoCode,
  type CheckedPromoCode,
  type CreatePromoCode,
  type PlanPeriod
} from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { CheckoutDiscount } from './payment-gateway.js'
import {
  type Discounted,
  discountEnd,
  discountOf,
  normalizeCode,
  PROMO_HOLD_GRACE_MS,
  PROMO_RESERVATION_MS,
  type PromoRule,
  stateOf,
  type StoredPromoCode
} from './promo-rules.js'
import { PROMO_STATE } from '@quaerentor/contracts'

/** The token of `PromoCodes` among the providers. */
export const PROMO_CODES = Symbol('PromoCodes')

/** Why a user's code was refused. Unknown, switched off, expired and used up are told alike (`Invalid`), so that a guess learns nothing. */
export const PROMO_REFUSAL = {
  Invalid: 'invalid',
  /** This user used this code already: a code is used once per user. They know it, so it is told. */
  Used: 'used',
  /** Too many wrong codes lately: no code is looked at until the window has passed. */
  TooManyGuesses: 'too-many-guesses'
} as const
export type PromoRefusal = (typeof PROMO_REFUSAL)[keyof typeof PROMO_REFUSAL]

/** A code as the store counts it. */
export interface PromoCodeRow extends StoredPromoCode {
  /** Payments that used it (every mode: each use keeps its own, so the test ones can be left out by one change of `USES_COUNTED`). */
  readonly uses: number
  /** The people whose checkouts hold a use of it now and are not paid yet. */
  readonly reserved: number
}

/** What is counted of one code at a time, in one transaction. */
export interface PromoTallies {
  /** Uses made by payments. */
  readonly uses: number
  /** People other than the asking one whose unpaid checkouts hold a use now. */
  readonly reservedByOthers: number
  /** Whether the asking user used the code by a payment. */
  readonly usedByUser: boolean
}

/** What is written when a checkout takes one of a code's uses. */
export interface PromoReservation {
  /** The checkout's id: a use and its checkout are one. */
  readonly id: string
  readonly codeId: string
  readonly userId: string
  readonly createdAt: Date
  readonly reservedUntil: Date
}

/** One reservation in a transaction of the store, which holds the code for the rest of it, so that two checkouts never take its last use both. */
export interface PromoUnit {
  /** Holds a code for the rest of the transaction. */
  lock(codeId: string): Promise<void>
  /** The code as it is now. */
  code(id: string): Promise<StoredPromoCode | null>
  tallies(codeId: string, userId: string, now: Date): Promise<PromoTallies>
  reserve(reservation: PromoReservation): Promise<void>
}

/** A use of a code that a paid checkout made, with what decides how long its discount lasts. */
export interface PromoUseOfSubscription {
  readonly rule: PromoRule
  readonly usedAt: Date
  readonly period: PlanPeriod
}

/** The store of the promo codes and their uses. */
export interface PromoStore {
  list(now: Date): Promise<readonly PromoCodeRow[]>
  byCode(code: string): Promise<StoredPromoCode | null>
  /** Makes a code; false when one of that name exists. */
  create(code: StoredPromoCode): Promise<boolean>
  /** Changes what may change of a code, and answers it as it is then; nothing for one that does not exist. */
  change(id: string, change: ChangePromoCode, now: Date): Promise<PromoCodeRow | null>
  transaction<T>(work: (unit: PromoUnit) => Promise<T>): Promise<T>
  /** Gives back the use a checkout held, when it was not paid (the gateway refused); a used one stays. */
  release(checkoutId: string): Promise<void>
  /** The use the payment of a subscription made, if it used a code. */
  usedBy(subscriptionId: string): Promise<PromoUseOfSubscription | null>
}

/** Wrong codes one user may try in a window before none of theirs is looked at, and all users together (a farm of accounts). */
export const MOST_MISSES_PER_USER = 5
export const MOST_MISSES_IN_ALL = 120
export const MISS_WINDOW_MS = 10 * 60 * 1000

/** The most users whose misses are remembered at once; the oldest is forgotten first, so the memory stays bounded. */
const MOST_USERS_REMEMBERED = 10_000

/**
 * The limit on guessing codes (task 17.5): a user who has tried `MOST_MISSES_PER_USER` wrong codes in `MISS_WINDOW_MS` is not looked at until the oldest
 * of those has passed, and all users together are held to `MOST_MISSES_IN_ALL`. In this process's memory: a restart forgets it, and with several API
 * processes each has its own; a code is also long enough (a chosen word and digits) that its being hit at random is the admin's choice of it.
 */
export class PromoGuessLimit {
  private readonly perUser = new Map<string, number[]>()
  private all: number[] = []

  /** Whether the user may try a code now. */
  allows(userId: string, now: number): boolean {
    this.all = this.all.filter((at) => at > now - MISS_WINDOW_MS)
    return this.timesOf(userId, now).length < MOST_MISSES_PER_USER && this.all.length < MOST_MISSES_IN_ALL
  }

  /** Takes back the newest miss of the user: the code they tried was right. */
  forgive(userId: string, now: number): void {
    const times = this.timesOf(userId, now)
    const last = times.pop()
    if (last === undefined) return
    this.perUser.set(userId, times)
    const at = this.all.lastIndexOf(last)
    if (at >= 0) this.all.splice(at, 1)
  }

  /** Counts a wrong code of the user. */
  miss(userId: string, now: number): void {
    const times = this.timesOf(userId, now)
    times.push(now)
    this.perUser.delete(userId)
    this.perUser.set(userId, times)
    this.all.push(now)
    if (this.perUser.size > MOST_USERS_REMEMBERED) {
      const [oldest] = this.perUser.keys()
      if (oldest !== undefined) this.perUser.delete(oldest)
    }
  }

  private timesOf(userId: string, now: number): number[] {
    return (this.perUser.get(userId) ?? []).filter((at) => at > now - MISS_WINDOW_MS)
  }
}

/** A code that holds a use for a checkout: what the buyer is told, and what the gateway is asked. */
export interface ReservedPromo {
  readonly discounted: Discounted
  readonly discount: CheckoutDiscount
}

/** The plan's period and its price in cents, as the checkout shows them. */
export interface PricePaid {
  readonly period: PlanPeriod
  readonly amountCents: number
}

/** Why an admin's new code was refused. */
export const PROMO_CREATE_FAILURE = { Exists: 'exists' } as const
export type PromoCreateFailure = (typeof PROMO_CREATE_FAILURE)[keyof typeof PROMO_CREATE_FAILURE]

/**
 * The promo codes (task 17.5, billing "Promo codes"): the admins make and switch them, a user's code is checked before the checkout, and the checkout
 * that takes a code holds one of its uses, which a payment confirms and a left checkout gives back by time. The number of uses is kept in one
 * transaction that holds the code, so two checkouts at once never take the last use both; a user uses a code once; the guessing of codes is limited.
 */
export class PromoCodes {
  constructor(
    private readonly store: PromoStore,
    private readonly clock: Clock,
    private readonly newId: () => string,
    /** The lowest amount of a payment the gateway takes. */
    private readonly lowestPaymentCents: number,
    private readonly guesses: PromoGuessLimit = new PromoGuessLimit()
  ) {}

  async list(): Promise<AdminPromoCodes> {
    const now = this.clock.now()
    return { codes: (await this.store.list(now)).map((row) => adminOf(row, now)) }
  }

  async create(input: CreatePromoCode, adminId: string): Promise<Result<AdminPromoCode, PromoCreateFailure>> {
    const now = this.clock.now()
    const code: StoredPromoCode = {
      id: this.newId(),
      code: input.code,
      kind: input.kind,
      value: input.value,
      span: input.span,
      payments: input.payments,
      expiresAt: input.expiresAt === null ? null : new Date(input.expiresAt),
      maxUses: input.maxUses,
      active: true,
      note: input.note,
      createdAt: now,
      createdBy: { id: adminId, email: null }
    }
    if (!(await this.store.create(code))) return failed(PROMO_CREATE_FAILURE.Exists)
    const made = (await this.store.list(now)).find(({ id }) => id === code.id)
    return made === undefined ? failed(PROMO_CREATE_FAILURE.Exists) : succeeded(adminOf(made, now))
  }

  /** Changes what may change of a code; nothing for one that does not exist. */
  async change(id: string, change: ChangePromoCode): Promise<AdminPromoCode | null> {
    const now = this.clock.now()
    const row = await this.store.change(id, change, now)
    return row === null ? null : adminOf(row, now)
  }

  /** What a code would do to a price, told before the checkout; it holds no use. */
  async check(userId: string, text: string, price: PricePaid): Promise<Result<CheckedPromoCode, PromoRefusal>> {
    const looked = await this.look(userId, text, (code) => Promise.resolve(this.discountFor(code, price)))
    if (!looked.ok) return looked
    const { code, made: discounted } = looked.value
    if (discounted === null) return failed(PROMO_REFUSAL.Invalid)
    return succeeded({
      kind: code.kind,
      value: code.value,
      price: {
        priceCents: discounted.priceCents,
        payCents: discounted.payCents,
        payments: discounted.payments,
        cut: discounted.cut
      }
    })
  }

  /**
   * Takes one of a code's uses for a checkout, for an hour or until the code ends: the use counts only when the payment is confirmed
   * (`BillingUnit.confirmPromoUse`), and a checkout that is left gives it back by time. The discount is worked out here and is what the gateway is asked.
   */
  async reserve(
    userId: string,
    text: string,
    price: PricePaid,
    checkoutId: string
  ): Promise<Result<ReservedPromo, PromoRefusal>> {
    const now = this.clock.now()
    const looked = await this.look(userId, text, async (code, unit) => {
      // A code that takes nothing off this price (it is the lowest the gateway takes already) holds no use
      const discounted = this.discountFor(code, price)
      if (discounted === null) return null
      // The gateway's discount ends first, and the hold a little after it, so that a payment made at the last moment and confirmed late still
      // has its use
      const endsAt = new Date(Math.min(now.getTime() + PROMO_RESERVATION_MS, code.expiresAt?.getTime() ?? Infinity))
      const reservedUntil = new Date(endsAt.getTime() + PROMO_HOLD_GRACE_MS)
      await unit.reserve({ id: checkoutId, codeId: code.id, userId, createdAt: now, reservedUntil })
      return { discounted, endsAt }
    })
    if (!looked.ok) return looked
    if (looked.value.made === null) return failed(PROMO_REFUSAL.Invalid)
    const { discounted, endsAt } = looked.value.made
    return succeeded({
      discounted,
      discount: { offCents: discounted.offCents, payments: discounted.payments, expiresAt: endsAt }
    })
  }

  /** What a code does to a price, or nothing when it takes nothing off it. */
  private discountFor(code: StoredPromoCode, price: PricePaid): Discounted | null {
    const discounted = discountOf(code, price.period, price.amountCents, this.lowestPaymentCents)
    return discounted.offCents < 1 ? null : discounted
  }

  /** Gives back the use a checkout held, when its gateway refused to make it. */
  release(checkoutId: string): Promise<void> {
    return this.store.release(checkoutId)
  }

  /** Whether the subscription's payment used a code whose discount still lasts. */
  async discountActive(subscriptionId: string): Promise<boolean> {
    const use = await this.store.usedBy(subscriptionId)
    if (use === null) return false
    const end = discountEnd(use.rule, use.period, use.usedAt)
    return end === null || end.getTime() > this.clock.now().getTime()
  }

  /**
   * Looks a typed code up, under the limit on guessing, in a transaction that holds the code, and works on it when the code may give a use now: it
   * works, its uses with those held by others are not all taken, and this user has not used it. The try is counted against the user until the code proves right.
   */
  private async look<T>(
    userId: string,
    text: string,
    work: (code: StoredPromoCode, unit: PromoUnit) => Promise<T>
  ): Promise<Result<{ code: StoredPromoCode; made: T }, PromoRefusal>> {
    const now = this.clock.now()
    if (!this.guesses.allows(userId, now.getTime())) return failed(PROMO_REFUSAL.TooManyGuesses)
    // The try is counted before anything is awaited, so that requests sent together are counted together, and taken back when the code was right
    this.guesses.miss(userId, now.getTime())
    const name = normalizeCode(text)
    const found = name === null ? null : await this.store.byCode(name)
    const refused = (why: PromoRefusal): Result<never, PromoRefusal> => failed(why)
    if (found === null) return refused(PROMO_REFUSAL.Invalid)
    return this.store.transaction(async (unit) => {
      await unit.lock(found.id)
      const code = await unit.code(found.id)
      if (code === null) return refused(PROMO_REFUSAL.Invalid)
      const tallies = await unit.tallies(code.id, userId, now)
      if (tallies.usedByUser) return refused(PROMO_REFUSAL.Used)
      if (stateOf(code, now, tallies.uses + tallies.reservedByOthers) !== PROMO_STATE.Active) {
        return refused(PROMO_REFUSAL.Invalid)
      }
      const made = await work(code, unit)
      this.guesses.forgive(userId, now.getTime())
      return succeeded({ code, made })
    })
  }
}

/** A stored code as the admin area tells it. */
function adminOf(row: PromoCodeRow, now: Date): AdminPromoCode {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    value: row.value,
    span: row.span,
    payments: row.payments,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    maxUses: row.maxUses,
    active: row.active,
    state: stateOf(row, now, row.uses),
    uses: row.uses,
    reserved: row.reserved,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy
  }
}
