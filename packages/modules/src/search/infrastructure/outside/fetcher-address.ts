import { lookup } from 'node:dns/promises'
import { hostname, networkInterfaces } from 'node:os'
import { isIP } from 'node:net'
import {
  type AddressProblem,
  canonicalAddress,
  isMachineAddress,
  MAIN_SERVER_HOSTS,
  type MachineIdentity
} from '../../domain/fetching-servers.js'

// What a connection to a fetching server really reached (I-247): the page refuses an address at the moment it is added, by its text and by what its name resolves to then,
// but a name may lead somewhere else later. The same rule is held to the remote address of the socket, before the secret is sent over it.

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
export const resolveAll = async (host: string): Promise<string[]> => {
  try {
    return (await lookup(host, { all: true })).map(({ address }) => address)
  } catch {
    return []
  }
}

/** The addresses that a name resolves to, none for a name that is not there, and a failure of the resolver itself thrown: the guard must not take a failed lookup for "none". */
export const strictResolver =
  (find: (host: string) => Promise<{ address: string }[]> = (host) => lookup(host, { all: true })) =>
  async (host: string): Promise<string[]> => {
    try {
      return (await find(host)).map(({ address }) => address)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOTFOUND' || code === 'ENODATA') return []
      throw error
    }
  }

/** How long the addresses of the main server's own services are kept: they change with a deployment, and a connection must not wait for the resolver each time. */
export const OWN_KEPT_MS = 60_000
/** How long after a lookup that failed the next one is tried: the last addresses that were read go on meanwhile. */
export const OWN_RETRY_MS = 5000

export interface ConnectionGuardParts {
  /** The machine as it knows itself, and what a name resolves to (it throws when it cannot say): the tests give their own. */
  readonly machine?: () => MachineIdentity
  readonly resolve?: (host: string) => Promise<string[]>
  readonly now?: () => number
}

/** Judges what a connection reached: the remote address of its socket. */
export interface ConnectionGuard {
  /** Why the address that the socket is connected to is not allowed, or nothing. `host` is the name or the address that the connection was asked for. */
  problemOf(host: string, remote: string | undefined): Promise<AddressProblem | undefined>
}

/** Whether a host is written as an address, or is the name of this machine to itself: such a server is judged by its text alone, when it is added, and stays allowed where it is the machine (a local run, the tests). */
const judgedByTextAlone = (host: string): boolean =>
  isIP(host) !== 0 || host === 'localhost' || host.endsWith('.localhost')

/**
 * The rule of `fetcherAddressProblem` for a socket: the address that a connection reached is never the machine's (loopback, unspecified, link-local, its interfaces, IPv4 or IPv6,
 * an IPv4 address written in IPv6 too) nor one that a service of the main server has on the network of the compose file. A server that was added by a plain address or that is
 * `localhost` is not judged: the page judged its text, and a local fetching server is allowed as before.
 */
export class MachineConnectionGuard implements ConnectionGuard {
  private readonly machine: () => MachineIdentity
  private readonly resolve: (host: string) => Promise<string[]>
  private readonly now: () => number
  /** The addresses of the services that were read last, and when the next read is due. */
  private own: { readonly addresses: ReadonlySet<string>; readonly until: number } | undefined
  private reading: Promise<ReadonlySet<string>> | undefined

  constructor(parts: ConnectionGuardParts = {}) {
    this.machine = parts.machine ?? ownMachine
    this.resolve = parts.resolve ?? strictResolver()
    this.now = parts.now ?? Date.now
  }

  async problemOf(host: string, remote: string | undefined): Promise<AddressProblem | undefined> {
    const name = host
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '')
      .toLowerCase()
    if (judgedByTextAlone(name)) return undefined
    // A socket that has no remote address was never connected to anything that can be judged: the caller does not use it
    if (remote === undefined || remote === '') return 'address-machine'
    const reached = canonicalAddress(remote)
    const machine = this.machine()
    const known: MachineIdentity = {
      names: machine.names,
      addresses: new Set([...machine.addresses].map(canonicalAddress))
    }
    if (isMachineAddress(reached, known)) return 'address-machine'
    return (await this.ownAddresses()).has(reached) ? 'address-main' : undefined
  }

  /** What the services of the main server resolve to: waited for once, then served from memory while a read in the background renews them, and kept when a read fails. */
  private ownAddresses(): Promise<ReadonlySet<string>> {
    if (this.own === undefined) return this.read()
    if (this.now() >= this.own.until) void this.read().catch(() => undefined)
    return Promise.resolve(this.own.addresses)
  }

  private read(): Promise<ReadonlySet<string>> {
    this.reading ??= Promise.all(MAIN_SERVER_HOSTS.filter((each) => each !== 'localhost').map(this.resolve))
      .then((found) => {
        const addresses = new Set(found.flat().map(canonicalAddress))
        this.own = { addresses, until: this.now() + OWN_KEPT_MS }
        return addresses
      })
      .catch((error: unknown) => {
        // Not known now: the last addresses go on, and the next connection tries again soon; with none read yet the connection is refused, as it cannot be judged
        if (this.own === undefined) throw error
        this.own = { addresses: this.own.addresses, until: this.now() + OWN_RETRY_MS }
        return this.own.addresses
      })
      .finally(() => {
        this.reading = undefined
      })
    return this.reading
  }
}

/** The guard that a connection has when none is given: one for the process, so that what the services resolve to is kept once. */
export const connectionGuard: ConnectionGuard = new MachineConnectionGuard()
