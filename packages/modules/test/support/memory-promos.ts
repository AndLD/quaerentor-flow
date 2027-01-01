import type { ChangePromoCode, PaymentMode, PlanPeriod } from '@quaerentor/contracts'
import type {
  PromoCodeRow,
  PromoReservation,
  PromoStore,
  PromoTallies,
  PromoUnit,
  PromoUseOfSubscription
} from '../../src/billing/application/promo-codes.js'
import type { StoredPromoCode } from '../../src/billing/application/promo-rules.js'

interface Use extends PromoReservation {
  state: 'reserved' | 'used'
  mode: PaymentMode | null
}

/**
 * The store of the promo codes in memory: a transaction is served one at a time, as the lock on a code of PostgreSQL serves them, and what it
 * reserved is kept only when its work does not throw.
 */
export class MemoryPromos implements PromoStore {
  readonly codes = new Map<string, StoredPromoCode>()
  readonly uses = new Map<string, Use>()
  /** The uses a payment confirmed, as the billing store writes them: by subscription, for the discount that still lasts. */
  readonly used = new Map<string, PromoUseOfSubscription>()
  private turn: Promise<unknown> = Promise.resolve()

  list(now: Date): Promise<readonly PromoCodeRow[]> {
    return Promise.resolve([...this.codes.values()].map((code) => this.row(code, now)))
  }

  byCode(code: string): Promise<StoredPromoCode | null> {
    return Promise.resolve([...this.codes.values()].find((each) => each.code === code) ?? null)
  }

  create(code: StoredPromoCode): Promise<boolean> {
    if ([...this.codes.values()].some((each) => each.code === code.code)) return Promise.resolve(false)
    this.codes.set(code.id, code)
    return Promise.resolve(true)
  }

  change(id: string, change: ChangePromoCode, now: Date): Promise<PromoCodeRow | null> {
    const found = this.codes.get(id)
    if (found === undefined) return Promise.resolve(null)
    const changed = {
      ...found,
      ...(change.active !== undefined && { active: change.active }),
      ...(change.expiresAt !== undefined && {
        expiresAt: change.expiresAt === null ? null : new Date(change.expiresAt)
      }),
      ...(change.maxUses !== undefined && { maxUses: change.maxUses }),
      ...(change.note !== undefined && { note: change.note })
    }
    this.codes.set(id, changed)
    return Promise.resolve(this.row(changed, now))
  }

  transaction<T>(work: (unit: PromoUnit) => Promise<T>): Promise<T> {
    const run = this.turn.then(async () => {
      const before = new Map(this.uses)
      const unit: PromoUnit = {
        lock: () => Promise.resolve(),
        code: (id) => Promise.resolve(this.codes.get(id) ?? null),
        tallies: (codeId, userId, now) => Promise.resolve(this.tallies(codeId, userId, now)),
        reserve: async (reservation) => {
          // A turn later than a real insert, so that a missing lock would show as two checkouts taking one use
          await Promise.resolve()
          this.uses.set(reservation.id, { ...reservation, state: 'reserved', mode: null })
        }
      }
      try {
        return await work(unit)
      } catch (error) {
        this.uses.clear()
        before.forEach((use, key) => this.uses.set(key, use))
        throw error
      }
    })
    this.turn = run.catch(() => undefined)
    return run
  }

  release(checkoutId: string): Promise<void> {
    if (this.uses.get(checkoutId)?.state === 'reserved') this.uses.delete(checkoutId)
    return Promise.resolve()
  }

  usedBy(subscriptionId: string): Promise<PromoUseOfSubscription | null> {
    return Promise.resolve(this.used.get(subscriptionId) ?? null)
  }

  /** A payment confirmed the checkout: its reserved use becomes a use of its subscription, as `BillingUnit.confirmPromoUse` does. */
  confirm(checkoutId: string, subscriptionId: string, mode: PaymentMode, at: Date, period: PlanPeriod): void {
    const use = this.uses.get(checkoutId)
    const code = use === undefined ? undefined : this.codes.get(use.codeId)
    if (use?.state !== 'reserved' || code === undefined) return
    this.uses.set(checkoutId, { ...use, state: 'used', mode })
    this.used.set(subscriptionId, { rule: code, usedAt: at, period })
  }

  private tallies(codeId: string, userId: string, now: Date): PromoTallies {
    const of = [...this.uses.values()].filter((use) => use.codeId === codeId)
    const holders = new Set(
      of
        .filter((use) => use.state === 'reserved' && use.reservedUntil > now && use.userId !== userId)
        .map((use) => use.userId)
    )
    return {
      uses: of.filter((use) => use.state === 'used').length,
      usedByUser: of.some((use) => use.state === 'used' && use.userId === userId),
      reservedByOthers: holders.size
    }
  }

  private row(code: StoredPromoCode, now: Date): PromoCodeRow {
    const of = [...this.uses.values()].filter((use) => use.codeId === code.id)
    const holders = new Set(
      of.filter((use) => use.state === 'reserved' && use.reservedUntil > now).map((use) => use.userId)
    )
    return { ...code, uses: of.filter((use) => use.state === 'used').length, reserved: holders.size }
  }
}
