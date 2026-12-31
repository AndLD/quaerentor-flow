import { lookup } from 'node:dns/promises'
import { hostname, networkInterfaces } from 'node:os'
import { isIP } from 'node:net'
import {
  type AddressProblem,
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

/**
 * An address in one form, whatever the way it is written: no zone, lower case, IPv6 as a URL writes it, and an IPv4 address written in IPv6 (`::ffff:127.0.0.1`,
 * `::ffff:7f00:1`, or the old `::127.0.0.1`) as the plain IPv4 one. A text that is no address is returned as it is, lower case.
 */
export function canonicalAddress(address: string): string {
  const text = address
    .replace(/%.*$/, '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
  if (isIP(text) !== 6) return text
  const written = URL.parse(`http://[${text}]/`)?.hostname.replace(/^\[|\]$/g, '') ?? text
  // An IPv4 address inside an IPv6 one: mapped (`::ffff:`), the old compatible form (`::`), or through NAT64 (`64:ff9b::`). `::1` has one group and is an IPv6 address of its own.
  const inside = /^(?:::(?:ffff:)?|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(written)
  if (inside?.[1] === undefined || inside[2] === undefined) return written
  const high = Number.parseInt(inside[1], 16)
  const low = Number.parseInt(inside[2], 16)
  return `${String(high >> 8)}.${String(high & 255)}.${String(low >> 8)}.${String(low & 255)}`
}

/** How long the addresses of the main server's own services are kept: they change with a deployment, and a connection must not wait for the resolver each time. */
const OWN_KEPT_MS = 60_000

export interface ConnectionGuardParts {
  /** The machine as it knows itself, and what a name resolves to: the tests give their own. */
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
  private own: { readonly at: number; readonly addresses: Promise<ReadonlySet<string>> } | undefined

  constructor(parts: ConnectionGuardParts = {}) {
    this.machine = parts.machine ?? ownMachine
    this.resolve = parts.resolve ?? resolveAll
    this.now = parts.now ?? Date.now
  }

  async problemOf(host: string, remote: string | undefined): Promise<AddressProblem | undefined> {
    const name = host
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '')
      .toLowerCase()
    if (judgedByTextAlone(name)) return undefined
    // A socket with no remote address is not connected to anything that can be judged: it is not used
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

  private ownAddresses(): Promise<ReadonlySet<string>> {
    const now = this.now()
    if (this.own === undefined || now - this.own.at >= OWN_KEPT_MS) {
      const addresses = Promise.all(MAIN_SERVER_HOSTS.filter((each) => each !== 'localhost').map(this.resolve)).then(
        (found) => new Set(found.flat().map(canonicalAddress))
      )
      this.own = { at: now, addresses }
    }
    return this.own.addresses
  }
}

/** The guard that a connection has when none is given: one for the process, so that what the services resolve to is kept once. */
export const connectionGuard: ConnectionGuard = new MachineConnectionGuard()
