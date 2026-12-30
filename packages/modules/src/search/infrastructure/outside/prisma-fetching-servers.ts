import { Prisma } from '../../../generated/prisma/client.js'
import type { Database } from '../../../database/index.js'
import type { FetchingStore } from '../../application/fetching-choice.js'
import {
  type FetchingServer,
  type FetchingSnapshot,
  isServerName,
  MAIN_SERVER,
  READS_ALL,
  type ReadsRule,
  serverAddressProblem,
  unreadOf
} from '../../domain/fetching-servers.js'

/** The list was changed by another save since the one that wants to change it read it. */
export class FetchingChanged extends Error {
  constructor(readonly version: number) {
    super(`the fetching servers changed meanwhile: they stand at version ${String(version)}`)
    this.name = 'FetchingChanged'
  }
}

/** What is wrong with a change of the list, so that nothing is written. */
export class FetchingRefused extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = 'FetchingRefused'
  }
}

/** A change that would leave sources with no server that reads them: nothing is written. */
export class FetchingUnread extends Error {
  constructor(readonly sources: readonly string[]) {
    super(`no server would read ${sources.join(', ')}`)
    this.name = 'FetchingUnread'
  }
}

/** A server that has not passed a check cannot be given sources. */
export class FetchingUnchecked extends Error {
  constructor(readonly server: string) {
    super(`${server} has not passed a check, so it is given no source`)
    this.name = 'FetchingUnchecked'
  }
}

/** The servers of the list, the rules and the version, as a change sees them in its own transaction. */
type Snapshot = FetchingSnapshot

/** What a change may ask for beyond its own work: a look at the servers as they would stand, which refuses it by throwing. */
export type FetchingGuard = (after: Snapshot) => void

/** The rules as the JSON that the store keeps. */
const jsonOf = (rules: Readonly<Record<string, ReadsRule>>): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(rules)) as Prisma.InputJsonValue

const RULE_KINDS = new Set(['all', 'only', 'except'])

/** The rule in a stored value, or nothing when it is not one: a rule that cannot be read leaves its server reading nothing. */
function ruleOf(value: unknown): ReadsRule | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { kind, sources } = value as { kind?: unknown; sources?: unknown }
  if (typeof kind !== 'string' || !RULE_KINDS.has(kind)) return undefined
  if (kind === 'all') return READS_ALL
  if (!Array.isArray(sources) || sources.some((source) => typeof source !== 'string')) return undefined
  return { kind: kind as 'only' | 'except', sources: sources as string[] }
}

function rulesOf(value: unknown): Record<string, ReadsRule> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const rules: Record<string, ReadsRule> = {}
  for (const [name, stored] of Object.entries(value)) {
    const rule = ruleOf(stored)
    if (rule !== undefined) rules[name] = rule
  }
  return rules
}

/**
 * The fetching servers in the store (28.4): the list and the one record of the rules, read together in one transaction, so that a process takes the whole of
 * them at one version or none. Every change raises the version. The writes are the command of 28.4's and the page of 28.10's; a process of the service only reads.
 */
export class PrismaFetchingServers implements FetchingStore {
  constructor(
    private readonly database: Database,
    private readonly now: () => Date = () => new Date()
  ) {}

  async read(): Promise<FetchingSnapshot> {
    const [rows, record] = await this.database.$transaction(
      [
        this.database.outsideFetcher.findMany({ orderBy: { createdAt: 'asc' } }),
        this.database.outsideFetchingRules.findUnique({ where: { id: 1 } })
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
    )
    return {
      version: record?.version ?? 0,
      servers: rows.map((row): FetchingServer => ({
        name: row.name,
        address: row.address,
        publicAddress: row.publicAddress,
        sealedSecret: row.sealedSecret,
        paused: row.paused,
        checked: row.checkedAt !== null,
        certificateFingerprint: row.certificateFingerprint
      })),
      rules: rulesOf(record?.rules)
    }
  }

  /**
   * Adds a server. It reads nothing until its rule is saved, so that it never starts with sources that nobody meant for it; `checked` says whether it has passed a check:
   * the page adds one unchecked, which takes no request until a check passes, and the command of 28.4 adds one that its operator checked by hand.
   */
  async add(
    server: Omit<FetchingServer, 'paused' | 'checked' | 'certificateFingerprint'>,
    checked: boolean
  ): Promise<number> {
    if (!isServerName(server.name)) throw new FetchingRefused(`"${server.name}" cannot name a fetching server`)
    const problem = serverAddressProblem(server.address)
    if (problem !== undefined) throw new FetchingRefused(problem)
    if (server.publicAddress.trim() === '') throw new FetchingRefused('the public address is empty')
    return this.change(async (tx) => {
      if ((await tx.outsideFetcher.findUnique({ where: { name: server.name }, select: { name: true } })) !== null) {
        throw new FetchingRefused(`there is a fetching server named ${server.name} already`)
      }
      await tx.outsideFetcher.create({
        data: { ...server, createdAt: this.now(), ...(checked && { checkedAt: this.now() }) }
      })
    })
  }

  /** A server passed a check: it may be given sources from now on, and a certificate that it proved is pinned (`undefined` leaves the pin as it was). */
  async markChecked(
    name: string,
    certificateFingerprint?: string,
    /** The address and sealed secret that the check read: a server taken away and added again, or given a new secret, meanwhile is not the one that passed. */
    read?: { readonly address: string; readonly sealedSecret: string }
  ): Promise<number> {
    return this.change(async (tx) => {
      const updated = await tx.outsideFetcher.updateMany({
        where: { name, ...(read !== undefined && { address: read.address, sealedSecret: read.sealedSecret }) },
        data: {
          checkedAt: this.now(),
          ...(certificateFingerprint !== undefined && { certificateFingerprint })
        }
      })
      if (updated.count === 0) throw new FetchingRefused(`there is no fetching server named ${name}`)
    })
  }

  /**
   * Replaces the rules of every server at once. With the version that the caller read, it is refused when another save came in between; with a guard, when it refuses the servers
   * as they would stand. A server that has not passed a check is given nothing, and a source that no server would read refuses the whole save: all the servers change or none.
   */
  async replaceRules(
    rules: Readonly<Record<string, ReadsRule>>,
    readAtVersion?: number,
    guard?: FetchingGuard
  ): Promise<number> {
    return this.change(
      async (tx) => {
        const rows = await tx.outsideFetcher.findMany({ select: { name: true, checkedAt: true } })
        const names = new Set(rows.map(({ name }) => name))
        const unknown = Object.keys(rules).filter((name) => name !== MAIN_SERVER && !names.has(name))
        if (unknown.length > 0) throw new FetchingRefused(`there is no fetching server named ${unknown.join(', ')}`)
        for (const { name, checkedAt } of rows) {
          const rule = Object.hasOwn(rules, name) ? rules[name] : undefined
          if (checkedAt === null && rule !== undefined && !readsNothing(rule)) throw new FetchingUnchecked(name)
        }
        await tx.outsideFetchingRules.upsert({
          where: { id: 1 },
          create: { id: 1, rules: jsonOf(rules), updatedAt: this.now() },
          update: { rules: jsonOf(rules), updatedAt: this.now() }
        })
      },
      readAtVersion,
      guard
    )
  }

  async pause(name: string, paused: boolean, guard?: FetchingGuard): Promise<number> {
    return this.change(
      async (tx) => {
        if ((await tx.outsideFetcher.updateMany({ where: { name }, data: { paused } })).count === 0) {
          throw new FetchingRefused(`there is no fetching server named ${name}`)
        }
      },
      undefined,
      guard
    )
  }

  /** Gives a server a new secret, sealed: from the next request. */
  async replaceSecret(name: string, sealedSecret: string): Promise<number> {
    return this.change(async (tx) => {
      if ((await tx.outsideFetcher.updateMany({ where: { name }, data: { sealedSecret } })).count === 0) {
        throw new FetchingRefused(`there is no fetching server named ${name}`)
      }
    })
  }

  /** Takes a server away, with its rule. */
  async remove(name: string, guard?: FetchingGuard): Promise<number> {
    return this.change(
      async (tx) => {
        if ((await tx.outsideFetcher.deleteMany({ where: { name } })).count === 0) {
          throw new FetchingRefused(`there is no fetching server named ${name}`)
        }
        const record = await tx.outsideFetchingRules.findUnique({ where: { id: 1 } })
        const kept = Object.fromEntries(Object.entries(rulesOf(record?.rules)).filter(([ruled]) => ruled !== name))
        await tx.outsideFetchingRules.update({ where: { id: 1 }, data: { rules: jsonOf(kept), updatedAt: this.now() } })
      },
      undefined,
      guard
    )
  }

  /** One change in one transaction, which raises the version; with `readAtVersion`, refused when the version is another. */
  private async change(
    write: (tx: Prisma.TransactionClient) => Promise<void>,
    readAtVersion?: number,
    guard?: FetchingGuard
  ): Promise<number> {
    return this.database.$transaction(
      async (tx) => {
        // The row of the record is locked first, so that two saves at once take turns
        await tx.outsideFetchingRules.upsert({
          where: { id: 1 },
          create: { id: 1, updatedAt: this.now() },
          update: { updatedAt: this.now() }
        })
        const locked = await tx.$queryRaw<
          { version: number }[]
        >`select version from outside_fetching_rules where id = 1 for update`
        const version = locked[0]?.version ?? 0
        if (readAtVersion !== undefined && readAtVersion !== version) throw new FetchingChanged(version)
        await write(tx)
        if (guard !== undefined) guard(await this.snapshotIn(tx, version))
        const next = await tx.outsideFetchingRules.update({ where: { id: 1 }, data: { version: { increment: 1 } } })
        return next.version
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    )
  }

  /** The servers and rules as they stand inside a change, written but not yet committed: what a guard judges. */
  private async snapshotIn(tx: Prisma.TransactionClient, version: number): Promise<FetchingSnapshot> {
    const [rows, record] = await Promise.all([
      tx.outsideFetcher.findMany({ orderBy: { createdAt: 'asc' } }),
      tx.outsideFetchingRules.findUnique({ where: { id: 1 } })
    ])
    return {
      version,
      servers: rows.map((row) => ({
        name: row.name,
        address: row.address,
        publicAddress: row.publicAddress,
        sealedSecret: row.sealedSecret,
        paused: row.paused,
        checked: row.checkedAt !== null,
        certificateFingerprint: row.certificateFingerprint
      })),
      rules: rulesOf(record?.rules)
    }
  }
}

/** A rule that gives its server nothing to read: only the sources named, and none named. */
const readsNothing = (rule: ReadsRule): boolean => rule.kind === 'only' && rule.sources.length === 0

/** The guard of a change that must leave no source unread. */
export const leaveNoSourceUnread: FetchingGuard = (after) => {
  const unread = unreadOf(after)
  if (unread.length > 0) throw new FetchingUnread(unread)
}
