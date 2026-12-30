import { randomBytes } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { hostname, networkInterfaces } from 'node:os'
import {
  type AddedFetchingServer,
  type AddFetchingServer,
  type CheckedFetchingServer,
  FETCHER_PROBLEM,
  type FetcherProblem,
  type FetchingRule,
  type FetchingServers,
  MAIN_FETCHER,
  type SaveFetchingRules
} from '@quaerentor/contracts'
import type {
  Clock,
  FetcherChecks,
  FetcherState,
  FetcherLoad,
  FetcherStates,
  OutsideCounts,
  OutsideCountsOf,
  SecretEncrypter
} from '@quaerentor/kernel'
import {
  FEEDS_SOURCE,
  fetcherAddressProblem,
  fetcherSecretPlace,
  FetchingChanged,
  FetchingRefused,
  type FetchingSnapshot,
  FetchingUnchecked,
  FetchingUnread,
  isMachineAddress,
  isServerName,
  MAIN_SERVER_HOSTS,
  leaveNoSourceUnread,
  MAIN_SERVER,
  type MachineIdentity,
  NAMED_SOURCES,
  PrismaFetchingServers,
  type ReadsRule,
  serverCounted,
  unreadOf
} from '../../search/index.js'
import { fetcherStartCommand } from './fetcher-command.js'

/** The token of `FetchingServersAdmin` among the providers. */
export const FETCHING_SERVERS_ADMIN = Symbol('FetchingServersAdmin')

const DAY_MS = 24 * 60 * 60 * 1000
/** How long a check may take: the connection, the proof of the certificate and the answer, and the runner that takes it up. */
const CHECK_WAIT_MS = 20_000

/** A server that is refused, with the reason that the page says in the admin's language. */
export class FetcherRefusal extends Error {
  constructor(readonly problem: FetcherProblem) {
    super(problem)
    this.name = 'FetcherRefusal'
  }
}

/** The save was made over a version that is no longer the latest: another admin saved meanwhile. */
export class FetchingVersionChanged extends Error {
  constructor(readonly version: number) {
    super(`the fetching servers stand at version ${String(version)} now`)
    this.name = 'FetchingVersionChanged'
  }
}

/** The change would leave sources that no server reads. */
export class SourcesWouldBeUnread extends Error {
  constructor(readonly sources: readonly string[]) {
    super(`no server would read ${sources.join(', ')}`)
    this.name = 'SourcesWouldBeUnread'
  }
}

/** The server has requests that it has not finished. */
export class ServerIsBusy extends Error {
  constructor(readonly open: number) {
    super(`the server has ${String(open)} requests that it has not finished`)
    this.name = 'ServerIsBusy'
  }
}

/** The machine as it knows itself, read when asked: its name and the addresses of its interfaces. */
export function ownMachine(): MachineIdentity {
  return {
    names: new Set([hostname().toLowerCase()]),
    addresses: new Set(
      Object.values(networkInterfaces())
        .flat()
        .flatMap((entry) => (entry === undefined ? [] : [entry.address.toLowerCase()]))
    )
  }
}

/** The addresses that a name resolves to, none for a name that does not resolve. */
const resolveAll = async (host: string): Promise<string[]> => {
  try {
    return (await lookup(host, { all: true })).map(({ address }) => address)
  } catch {
    return []
  }
}

export interface FetchingServersAdminParts {
  readonly store: PrismaFetchingServers
  /** The public key's encrypter, or none where the service has no key: it can seal no secret then. */
  readonly encrypter: SecretEncrypter | null
  readonly checks: FetcherChecks
  readonly states: FetcherStates
  readonly load: FetcherLoad
  readonly counts: OutsideCounts
  readonly clock: Clock
  /** The machine as it knows itself, and what a name resolves to: the tests give their own. */
  readonly machine?: () => MachineIdentity
  readonly resolve?: (host: string) => Promise<string[]>
  readonly secret?: () => string
}

const sourcesOfTheList = (): string[] => [...NAMED_SOURCES, FEEDS_SOURCE]

/**
 * The fetching servers in the admin area (task 28.10): adding one (its secret made here, sealed with the public key, and shown once), its check (made by a runner, which holds the key
 * pair that opens the secret), what every server reads, saved at once and refused when a source would be left with no server or when another admin saved first, a pause that is never
 * refused, a new secret, and taking one away. Every change reaches the runners within the 5 seconds they take to read the list again, with no restart. Never says a secret again.
 */
export class FetchingServersAdmin {
  constructor(private readonly parts: FetchingServersAdminParts) {}

  async view(): Promise<FetchingServers> {
    const now = this.parts.clock.now().getTime()
    // What the runners record on Redis is told as unknown when Redis does not answer: a change that was made is always answered, and so audited
    const [snapshot, states, load, day, week] = await Promise.all([
      this.parts.store.read(),
      this.parts.states.all().catch((): ReadonlyMap<string, FetcherState> => new Map()),
      this.parts.load.all().catch((): ReadonlyMap<string, number> => new Map()),
      this.parts.counts.since(now - DAY_MS).catch((): ReadonlyMap<string, OutsideCountsOf> => new Map()),
      this.parts.counts.since(now - 7 * DAY_MS).catch((): ReadonlyMap<string, OutsideCountsOf> => new Map())
    ])
    const requestsOf = (id: string, of: typeof day): { requests: number; refused: number; failed: number } => ({
      requests: of.get(serverCounted(id))?.requests ?? 0,
      refused: of.get(serverCounted(id))?.refused ?? 0,
      failed: of.get(serverCounted(id))?.failed ?? 0
    })
    const rule = (name: string): FetchingRule | null => {
      const stored = Object.hasOwn(snapshot.rules, name) ? snapshot.rules[name] : undefined
      return stored === undefined
        ? null
        : stored.kind === 'all'
          ? stored
          : { kind: stored.kind, sources: [...stored.sources] }
    }
    return {
      version: snapshot.version,
      sources: sourcesOfTheList(),
      servers: [
        {
          name: MAIN_FETCHER,
          main: true,
          address: null,
          publicAddress: null,
          paused: false,
          checked: true,
          pinned: false,
          answers: true,
          since: null,
          reads: rule(MAIN_SERVER) ?? { kind: 'all' },
          open: 0,
          day: requestsOf(MAIN_SERVER, day),
          week: requestsOf(MAIN_SERVER, week)
        },
        ...snapshot.servers.map((server) => {
          const state = states.get(server.name)
          return {
            name: server.name,
            main: false,
            address: server.address,
            publicAddress: server.publicAddress,
            paused: server.paused,
            checked: server.checked,
            pinned: server.certificateFingerprint !== null,
            answers: state?.answers ?? null,
            since: state === undefined ? null : new Date(state.since).toISOString(),
            reads: rule(server.name),
            open: load.get(server.name) ?? 0,
            day: requestsOf(server.name, day),
            week: requestsOf(server.name, week)
          }
        })
      ],
      now: new Date(now).toISOString()
    }
  }

  /** Adds a server, which reads nothing until it passes a check and an admin saves what it reads, and shows its secret this once. */
  async add(input: AddFetchingServer): Promise<AddedFetchingServer> {
    const name = input.name.trim()
    const address = input.address.trim()
    const publicAddress = input.publicAddress.trim()
    if (!isServerName(name)) throw new FetcherRefusal(FETCHER_PROBLEM.NameInvalid)
    if ((await this.parts.store.read()).servers.some((server) => server.name === name)) {
      throw new FetcherRefusal(FETCHER_PROBLEM.NameTaken)
    }
    await this.refuseAddress(address)
    if (!/^[A-Za-z0-9.:_[\]-]{1,253}$/.test(publicAddress)) throw new FetcherRefusal(FETCHER_PROBLEM.PublicAddressEmpty)
    const secret = this.newSecret()
    const sealedSecret = this.sealed(secret, name)
    await this.guarded(() => this.parts.store.add({ name, address, publicAddress, sealedSecret }, false))
    return { servers: await this.view(), secret, command: fetcherStartCommand(address, secret) }
  }

  /** The address is never the main server's own nor the machine's, by its text and by what its name resolves to. */
  private async refuseAddress(address: string): Promise<void> {
    const machine = (this.parts.machine ?? ownMachine)()
    const problem = fetcherAddressProblem(address, machine)
    if (problem !== undefined) throw new FetcherRefusal(problem)
    const host = new URL(address).hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
    const resolve = this.parts.resolve ?? resolveAll
    const resolved = await resolve(host)
    if (resolved.some((found) => isMachineAddress(found, machine)))
      throw new FetcherRefusal(FETCHER_PROBLEM.AddressMachine)
    // A name that resolves to what a service of the main server resolves to is that service
    const own = new Set(
      (await Promise.all(MAIN_SERVER_HOSTS.filter((each) => each !== 'localhost').map(resolve))).flat()
    )
    if (resolved.some((found) => own.has(found))) throw new FetcherRefusal(FETCHER_PROBLEM.AddressMain)
  }

  /** Checks a server, by a runner; a check that passes lets it be given sources, and pins its certificate when it had none. */
  async check(name: string, trustNewCertificate: boolean): Promise<CheckedFetchingServer> {
    await this.serverNamed(name)
    const result = await this.parts.checks.ask({ name, trustNewCertificate }, CHECK_WAIT_MS)
    return {
      outcome: result.outcome,
      detail: result.detail ?? null,
      pinned: result.pinned ?? false,
      servers: await this.view()
    }
  }

  /**
   * Saves what every server reads, at once or not at all. Refused when another admin saved since the form was opened, when a server that has not passed a check is given
   * something, when a rule names what is not a source of the list, and when a source would be left with no server.
   */
  async saveRules(input: SaveFetchingRules): Promise<FetchingServers> {
    const known = sourcesOfTheList()
    const rules: Record<string, ReadsRule> = {}
    for (const [name, rule] of Object.entries(input.rules)) {
      if (rule.kind === 'all') {
        rules[name] = { kind: 'all' }
        continue
      }
      if (rule.sources.some((source) => !known.includes(source)))
        throw new FetcherRefusal(FETCHER_PROBLEM.UnknownSource)
      // In the order of the list, none twice
      rules[name] = { kind: rule.kind, sources: known.filter((source) => rule.sources.includes(source)) }
    }
    await this.guarded(() => this.parts.store.replaceRules(rules, input.readAtVersion, leaveNoSourceUnread))
    return this.view()
  }

  /** Pauses a server or lets it work again. Never refused: when it leaves a source with no server, an admin who has seen the names says `confirmed`. */
  async pause(name: string, paused: boolean, confirmed: boolean): Promise<FetchingServers> {
    if (name === MAIN_FETCHER) throw new FetcherRefusal(FETCHER_PROBLEM.MainFixed)
    const before = unreadOf(await this.parts.store.read())
    await this.guarded(() =>
      this.parts.store.pause(
        name,
        paused,
        paused && !confirmed
          ? (after) => {
              const newly = unreadOf(after).filter((source) => !before.includes(source))
              if (newly.length > 0) throw new SourcesWouldBeUnread(newly)
            }
          : undefined
      )
    )
    return this.view()
  }

  /** Gives a server a new secret, shown this once: it holds from the next request. */
  async replaceSecret(name: string): Promise<AddedFetchingServer> {
    const server = await this.serverNamed(name)
    const secret = this.newSecret()
    const sealed = this.sealed(secret, name)
    await this.guarded(() => this.parts.store.replaceSecret(name, sealed))
    return { servers: await this.view(), secret, command: fetcherStartCommand(server.address, secret) }
  }

  /** Takes a server away with its rule: never when a source would be left with no server, and not while it has requests unfinished unless `withoutWaiting`. */
  async remove(name: string, withoutWaiting: boolean): Promise<FetchingServers> {
    if (name === MAIN_FETCHER) throw new FetcherRefusal(FETCHER_PROBLEM.MainFixed)
    await this.serverNamed(name)
    if (!withoutWaiting) {
      const open = (await this.parts.load.all()).get(name) ?? 0
      if (open > 0) throw new ServerIsBusy(open)
    }
    // A source is left with no server when no server reads it as the servers work now, and also when none would read it once every paused one worked again: a paused
    // server that alone reads a source leaves it unread only for a time, and taking it away makes that for good
    const snapshot = await this.parts.store.read()
    const beforeNow = unreadOf(snapshot)
    const beforeWorking = unreadOf(snapshot, true)
    await this.guarded(() =>
      this.parts.store.remove(name, (after) => {
        const newly = [
          ...unreadOf(after).filter((source) => !beforeNow.includes(source)),
          ...unreadOf(after, true).filter((source) => !beforeWorking.includes(source))
        ]
        if (newly.length > 0) throw new SourcesWouldBeUnread([...new Set(newly)])
      })
    )
    return this.view()
  }

  private async serverNamed(name: string): Promise<FetchingSnapshot['servers'][number]> {
    const server = (await this.parts.store.read()).servers.find((entry) => entry.name === name)
    if (server === undefined) throw new FetcherRefusal(FETCHER_PROBLEM.NoSuchServer)
    return server
  }

  /** A change of the store, whose refusals are the admin area's own. */
  private async guarded(change: () => Promise<unknown>): Promise<void> {
    try {
      await change()
    } catch (error) {
      throw translated(error)
    }
  }

  private sealed(secret: string, name: string): string {
    if (this.parts.encrypter === null) throw new FetcherRefusal(FETCHER_PROBLEM.SecretsNotConfigured)
    return this.parts.encrypter.encrypt(secret, fetcherSecretPlace(name))
  }

  private newSecret(): string {
    return (this.parts.secret ?? ((): string => randomBytes(48).toString('base64url')))()
  }
}

/** The refusals of the store as those of the admin area. */
function translated(error: unknown): unknown {
  if (error instanceof FetchingChanged) return new FetchingVersionChanged(error.version)
  if (error instanceof FetchingUnread) return new SourcesWouldBeUnread(error.sources)
  if (error instanceof FetchingUnchecked) return new FetcherRefusal(FETCHER_PROBLEM.NotChecked)
  if (error instanceof FetchingRefused) {
    return new FetcherRefusal(
      error.message.includes('already') ? FETCHER_PROBLEM.NameTaken : FETCHER_PROBLEM.NoSuchServer
    )
  }
  return error
}
