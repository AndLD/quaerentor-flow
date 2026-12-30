import { randomBytes } from 'node:crypto'
import type { SecretEncrypter } from '@quaerentor/kernel'
import {
  FEEDS_SOURCE,
  fetcherSecretPlace,
  type FetchingServer,
  type FetchingSnapshot,
  MAIN_SERVER,
  NAMED_SOURCES,
  READS_ALL,
  type ReadsRule
} from '../domain/fetching-servers.js'

/** What the command changes in the list of the fetching servers: the writes of the store, which the page of 28.10 uses too. */
export interface FetchingAdmin {
  read(): Promise<FetchingSnapshot>
  add(server: Omit<FetchingServer, 'paused' | 'checked' | 'certificateFingerprint'>, checked: boolean): Promise<number>
  replaceRules(rules: Readonly<Record<string, ReadsRule>>, readAtVersion?: number): Promise<number>
  pause(name: string, paused: boolean): Promise<number>
  replaceSecret(name: string, sealedSecret: string): Promise<number>
  remove(name: string): Promise<number>
}

const USAGE = `Usage: fetching-servers <command>
  list                                         the servers, what each reads, and the version
  add <name> <address> <public-address>        add a server; it reads nothing until "reads" is given; its secret is shown once
  reads <name|main> all                        the server reads every source
  reads <name|main> only <source>...           ... only the sources named
  reads <name|main> except <source>...         ... every source but those named
  pause <name> | resume <name>                 a paused server takes no new request
  secret <name>                                a new secret, shown once; it works from the next request, so change the server's too
  remove <name>
The sources: ${[...NAMED_SOURCES, FEEDS_SOURCE].join(', ')} (feeds are the feeds and sites of any address).
A public address is where the server goes out from, as the sites see it: "main" for one that goes out by the main server's own (the same VM).`

const ruleText = (rule: ReadsRule | undefined): string => {
  if (rule === undefined) return 'nothing yet'
  return rule.kind === 'all'
    ? 'everything'
    : `${rule.kind === 'only' ? 'only' : 'everything except'} ${rule.sources.join(', ')}`
}

/** A secret of 48 random bytes, as text. */
const newSecret = (): string => randomBytes(48).toString('base64url')

/**
 * The command that fills the list of the fetching servers (28.4), until the page of the admins (28.10) does: `list`, `add`, `reads`, `pause`, `resume`, `secret` and `remove`.
 * It prints what it did, and a secret only when it makes one, once. Returns the exit code: 0 done, 1 refused, 2 not understood.
 */
export async function fetchingServersCommand(
  args: readonly string[],
  parts: { readonly admin: FetchingAdmin; readonly encrypter: SecretEncrypter; readonly secret?: () => string },
  print: (line: string) => void
): Promise<number> {
  const [command, name, ...rest] = args
  const { admin, encrypter } = parts
  const makeSecret = parts.secret ?? newSecret
  try {
    if (command === 'list' && name === undefined) {
      const { version, servers, rules } = await admin.read()
      print(`Version ${String(version)}`)
      print(`main (built in): ${ruleText(rules[MAIN_SERVER] ?? READS_ALL)}`)
      for (const server of servers) {
        print(
          `${server.name} at ${server.address}, out by ${server.publicAddress}${server.paused ? ' (paused)' : ''}: ${ruleText(rules[server.name])}`
        )
      }
      return 0
    }
    if (command === 'add' && name !== undefined && rest.length === 2) {
      const [address, publicAddress] = rest as [string, string]
      const secret = makeSecret()
      // By hand, the operator checks the server as the guide says; the page of 28.10 checks it itself, and gives it no source before
      await admin.add(
        { name, address, publicAddress, sealedSecret: encrypter.encrypt(secret, fetcherSecretPlace(name)) },
        true
      )
      print(`Added ${name}. It reads nothing until you say what: reads ${name} all | only ... | except ...`)
      print(`Its secret, shown once: ${secret}`)
      print(
        'Start the fetching server with it as FETCHER_SECRET (docs/operations/service-deployment.md, "The fetching servers").'
      )
      return 0
    }
    if (command === 'reads' && name !== undefined && rest.length >= 1) {
      const [kind, ...sources] = rest as [string, ...string[]]
      const rule = ruleOfWords(kind, sources)
      if (rule === undefined) return usage(print)
      const { version, rules } = await admin.read()
      await admin.replaceRules({ ...rules, [name]: rule }, version)
      print(`${name} reads ${ruleText(rule)}.`)
      return 0
    }
    if ((command === 'pause' || command === 'resume') && name !== undefined && rest.length === 0) {
      await admin.pause(name, command === 'pause')
      print(`${name} is ${command === 'pause' ? 'paused' : 'taking requests again'}.`)
      return 0
    }
    if (command === 'secret' && name !== undefined && rest.length === 0) {
      const secret = makeSecret()
      await admin.replaceSecret(name, encrypter.encrypt(secret, fetcherSecretPlace(name)))
      print(`The new secret of ${name}, shown once: ${secret}`)
      return 0
    }
    if (command === 'remove' && name !== undefined && rest.length === 0) {
      await admin.remove(name)
      print(`${name} is taken away.`)
      return 0
    }
  } catch (error) {
    print(error instanceof Error ? error.message : String(error))
    return 1
  }
  return usage(print)
}

function usage(print: (line: string) => void): number {
  for (const line of USAGE.split('\n')) print(line)
  return 2
}

function ruleOfWords(kind: string, sources: readonly string[]): ReadsRule | undefined {
  if (kind === 'all' && sources.length === 0) return READS_ALL
  if ((kind !== 'only' && kind !== 'except') || sources.length === 0) return undefined
  const known = [...NAMED_SOURCES, FEEDS_SOURCE]
  if (sources.some((source) => !known.includes(source))) return undefined
  return { kind, sources: [...new Set(sources)] }
}
