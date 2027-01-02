import {
  type ChangePromoCode,
  PAYMENT_MODE,
  type PaymentMode,
  type PlanPeriod,
  type PromoKind,
  type PromoSpan
} from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import type {
  PromoCodeRow,
  PromoReservation,
  PromoStore,
  PromoTallies,
  PromoUnit,
  PromoUseOfSubscription
} from '../application/promo-codes.js'
import type { StoredPromoCode } from '../application/promo-rules.js'

type Transaction = Prisma.TransactionClient

/**
 * The modes of payment whose uses count against a code's number of uses, against a user's one use of it, and in the admin's counts: the live one
 * alone, since a test payment counts nowhere (17.15). Every use keeps its mode.
 */
export const USES_COUNTED: readonly PaymentMode[] = [PAYMENT_MODE.Live]

/** The longest a transaction of the codes may take, a lock waited for included. */
const TRANSACTION_MS = 20_000

const USED = 'used'
const RESERVED = 'reserved'

interface CodeRow {
  readonly id: string
  readonly code: string
  readonly kind: string
  readonly value: number
  readonly span: string
  readonly payments: number | null
  readonly expiresAt: Date | null
  readonly maxUses: number | null
  readonly active: boolean
  readonly note: string
  readonly createdAt: Date
  readonly admin: { readonly id: string; readonly email: string | null } | null
}

const SELECT = {
  id: true,
  code: true,
  kind: true,
  value: true,
  span: true,
  payments: true,
  expiresAt: true,
  maxUses: true,
  active: true,
  note: true,
  createdAt: true,
  admin: { select: { id: true, email: true } }
} as const

// The columns of the kind and the span are held to their values by checks of the table
const codeOf = ({ admin, ...row }: CodeRow): StoredPromoCode => ({
  ...row,
  kind: row.kind as PromoKind,
  span: row.span as PromoSpan,
  createdBy: admin
})

/**
 * The people, other than one, whose unpaid checkouts hold a use of a code now: one for each person, and one for each hold whose person's account is
 * erased (they are no one, so each is its own).
 */
async function holdersOf(
  database: Pick<Transaction, 'promoUse'>,
  codeId: string,
  now: Date,
  except: string | null
): Promise<number> {
  const held = { codeId, state: RESERVED, reservedUntil: { gt: now } }
  const [people, erased] = await Promise.all([
    database.promoUse.findMany({
      where: { ...held, userId: { not: except } },
      distinct: ['userId'],
      select: { userId: true }
    }),
    database.promoUse.count({ where: { ...held, userId: null } })
  ])
  return people.length + erased
}

/** What one reservation reads and writes, in one transaction of PostgreSQL. */
class PrismaPromoUnit implements PromoUnit {
  constructor(private readonly transaction: Transaction) {}

  async lock(codeId: string): Promise<void> {
    await this.transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`promo-code:${codeId}`}))`
  }

  async code(id: string): Promise<StoredPromoCode | null> {
    const row = await this.transaction.promoCode.findUnique({ where: { id }, select: SELECT })
    return row && codeOf(row)
  }

  async tallies(codeId: string, userId: string, now: Date): Promise<PromoTallies> {
    const [uses, usedByUser, holders] = await Promise.all([
      this.transaction.promoUse.count({ where: { codeId, state: USED, mode: { in: [...USES_COUNTED] } } }),
      this.transaction.promoUse.count({ where: { codeId, state: USED, userId, mode: { in: [...USES_COUNTED] } } }),
      holdersOf(this.transaction, codeId, now, userId)
    ])
    return { uses, usedByUser: usedByUser > 0, reservedByOthers: holders }
  }

  async reserve(reservation: PromoReservation): Promise<void> {
    await this.transaction.promoUse.create({ data: { ...reservation, state: RESERVED } })
  }
}

/** The store of the promo codes in PostgreSQL: the tables `promo_codes` and `promo_uses`. */
export class PrismaPromoStore implements PromoStore {
  constructor(private readonly database: Database) {}

  async list(now: Date): Promise<readonly PromoCodeRow[]> {
    const rows = await this.database.promoCode.findMany({
      select: SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
    return Promise.all(rows.map((row) => this.withCounts(row, now)))
  }

  async byCode(code: string): Promise<StoredPromoCode | null> {
    const row = await this.database.promoCode.findUnique({ where: { code }, select: SELECT })
    return row && codeOf(row)
  }

  async create(code: StoredPromoCode): Promise<boolean> {
    const { createdBy, ...data } = code
    try {
      await this.database.promoCode.create({ data: { ...data, createdBy: createdBy?.id ?? null } })
      return true
    } catch (error) {
      // The code's name is unique: a second one of the same name is refused
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false
      throw error
    }
  }

  async change(id: string, change: ChangePromoCode, now: Date): Promise<PromoCodeRow | null> {
    const { active, expiresAt, maxUses, note } = change
    const { count } = await this.database.promoCode.updateMany({
      where: { id },
      data: {
        ...(active !== undefined && { active }),
        ...(expiresAt !== undefined && { expiresAt: expiresAt === null ? null : new Date(expiresAt) }),
        ...(maxUses !== undefined && { maxUses }),
        ...(note !== undefined && { note })
      }
    })
    if (count === 0) return null
    const row = await this.database.promoCode.findUniqueOrThrow({ where: { id }, select: SELECT })
    return this.withCounts(row, now)
  }

  transaction<T>(work: (unit: PromoUnit) => Promise<T>): Promise<T> {
    return this.database.$transaction((transaction) => work(new PrismaPromoUnit(transaction)), {
      timeout: TRANSACTION_MS
    })
  }

  async release(checkoutId: string): Promise<void> {
    await this.database.promoUse.deleteMany({ where: { id: checkoutId, state: RESERVED } })
  }

  async usedBy(subscriptionId: string): Promise<PromoUseOfSubscription | null> {
    const use = await this.database.promoUse.findFirst({
      where: { subscriptionId, state: USED },
      select: { usedAt: true, code: { select: { kind: true, value: true, span: true, payments: true } } }
    })
    if (use?.usedAt == null) return null
    const subscription = await this.database.subscription.findUnique({
      where: { id: subscriptionId },
      select: { period: true }
    })
    if (subscription === null) return null
    return {
      rule: { ...use.code, kind: use.code.kind as PromoKind, span: use.code.span as PromoSpan },
      usedAt: use.usedAt,
      period: subscription.period as PlanPeriod
    }
  }

  private async withCounts(row: CodeRow, now: Date): Promise<PromoCodeRow> {
    const [uses, holders] = await Promise.all([
      this.database.promoUse.count({ where: { codeId: row.id, state: USED, mode: { in: [...USES_COUNTED] } } }),
      holdersOf(this.database, row.id, now, null)
    ])
    return { ...codeOf(row), uses, reserved: holders }
  }
}
