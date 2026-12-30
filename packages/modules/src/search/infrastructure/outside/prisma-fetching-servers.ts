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
  serverAddressProblem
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
        paused: row.paused
      })),
      rules: rulesOf(record?.rules)
    }
  }

  /** Adds a server. It reads nothing until its rule is saved, so that it never starts with sources that nobody meant for it. */
  async add(server: Omit<FetchingServer, 'paused'>): Promise<number> {
    if (!isServerName(server.name)) throw new FetchingRefused(`"${server.name}" cannot name a fetching server`)
    const problem = serverAddressProblem(server.address)
    if (problem !== undefined) throw new FetchingRefused(problem)
    if (server.publicAddress.trim() === '') throw new FetchingRefused('the public address is empty')
    return this.change(async (tx) => {
      await tx.outsideFetcher.create({ data: { ...server, createdAt: this.now() } })
    })
  }

  /** Replaces the rules of every server at once. With the version that the caller read, it is refused when another save came in between. */
  async replaceRules(rules: Readonly<Record<string, ReadsRule>>, readAtVersion?: number): Promise<number> {
    return this.change(async (tx) => {
      const names = new Set((await tx.outsideFetcher.findMany({ select: { name: true } })).map(({ name }) => name))
      const unknown = Object.keys(rules).filter((name) => name !== MAIN_SERVER && !names.has(name))
      if (unknown.length > 0) throw new FetchingRefused(`there is no fetching server named ${unknown.join(', ')}`)
      await tx.outsideFetchingRules.upsert({
        where: { id: 1 },
        create: { id: 1, rules: jsonOf(rules), updatedAt: this.now() },
        update: { rules: jsonOf(rules), updatedAt: this.now() }
      })
    }, readAtVersion)
  }

  async pause(name: string, paused: boolean): Promise<number> {
    return this.change(async (tx) => {
      if ((await tx.outsideFetcher.updateMany({ where: { name }, data: { paused } })).count === 0) {
        throw new FetchingRefused(`there is no fetching server named ${name}`)
      }
    })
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
  async remove(name: string): Promise<number> {
    return this.change(async (tx) => {
      if ((await tx.outsideFetcher.deleteMany({ where: { name } })).count === 0) {
        throw new FetchingRefused(`there is no fetching server named ${name}`)
      }
      const record = await tx.outsideFetchingRules.findUnique({ where: { id: 1 } })
      const kept = Object.fromEntries(Object.entries(rulesOf(record?.rules)).filter(([ruled]) => ruled !== name))
      await tx.outsideFetchingRules.update({ where: { id: 1 }, data: { rules: jsonOf(kept), updatedAt: this.now() } })
    })
  }

  /** One change in one transaction, which raises the version; with `readAtVersion`, refused when the version is another. */
  private async change(
    write: (tx: Prisma.TransactionClient) => Promise<void>,
    readAtVersion?: number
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
        const next = await tx.outsideFetchingRules.update({ where: { id: 1 }, data: { version: { increment: 1 } } })
        return next.version
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    )
  }
}
