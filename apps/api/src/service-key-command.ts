import { API_KEY_PROVIDER, type ApiKeyProvider } from '@quaerentor/contracts'
import {
  SERVICE_KEY_FAILURE,
  type ServiceKeyFailure,
  type ServiceKeys,
  type ServiceKeyStatus
} from '@quaerentor/modules/service-keys'

// The service's keys of the test runs, from the server's command line (record 0013); a page of the admin area comes with task 21.7.

export const SERVICE_KEY_COMMAND = 'service-key'

export const SERVICE_KEY_USAGE = `       operator service-key add <gemini|tavily> <label> [--cap <requests of a period>] [--input-price <n>]
         [--output-price <n>] [--request-price <n>]        (the key is read from standard input, never from the line)
       operator service-key list
       operator service-key put-back <id>
       operator service-key remove <id>
prices are in millionths of a dollar, of a million tokens or of a request`

export type ServiceKeyCommand =
  | {
      readonly action: 'add'
      readonly provider: ApiKeyProvider
      readonly label: string
      readonly cap?: number
      readonly prices: Readonly<Record<string, number>>
    }
  | { readonly action: 'list' }
  | { readonly action: 'put-back' | 'remove'; readonly id: string }

const PRICE_OPTIONS: Readonly<Record<string, string>> = {
  '--input-price': 'inputPerMillionTokens',
  '--output-price': 'outputPerMillionTokens',
  '--request-price': 'perRequest'
}

const providerOf = (value: string | undefined): ApiKeyProvider | undefined =>
  Object.values(API_KEY_PROVIDER).find((provider) => provider === value)

/** The command of the words after `service-key`, or null when they say none. */
export function parseServiceKeyCommand(args: readonly string[]): ServiceKeyCommand | null {
  const [action, ...rest] = args
  if (action === 'list') return rest.length === 0 ? { action } : null
  if (action === 'put-back' || action === 'remove') {
    return rest.length === 1 && rest[0] !== undefined ? { action, id: rest[0] } : null
  }
  const [name, label, ...options] = rest
  const provider = providerOf(name)
  if (action !== 'add' || provider === undefined || label === undefined || options.length % 2 !== 0) return null
  let cap: number | undefined
  const prices: Record<string, number> = {}
  for (let index = 0; index < options.length; index += 2) {
    const option = options[index] ?? ''
    const value = options[index + 1] ?? ''
    if (!/^\d{1,9}$/.test(value)) return null
    const price = PRICE_OPTIONS[option]
    if (price !== undefined) prices[price] = Number(value)
    else if (option === '--cap' && Number(value) > 0) cap = Number(value)
    else return null
  }
  return { action, provider, label, ...(cap !== undefined && { cap }), prices }
}

export interface ServiceKeyOperator {
  readonly serviceKeys: Pick<ServiceKeys, 'add' | 'list' | 'putBack' | 'remove'>
  /** The key, from standard input */
  readonly readKey: () => Promise<string>
}

const NOT_ADDED: Readonly<Record<ServiceKeyFailure, string>> = {
  [SERVICE_KEY_FAILURE.Known]: 'The service has this key already.',
  [SERVICE_KEY_FAILURE.NotConfigured]: 'No public key of the secrets is configured (SECRETS_PUBLIC_KEY).',
  [SERVICE_KEY_FAILURE.Refused]: 'The provider refuses the key.',
  [SERVICE_KEY_FAILURE.Unavailable]: 'The provider could not be asked about the key; nothing is saved.'
}

const lineOf = ({ id, provider, label, hint, cap, period, usage, outFor }: ServiceKeyStatus): string =>
  `${id}  ${provider}  ${label}  ${hint}  ${period}: ${String(usage.requests)} of ${String(cap)} requests, ` +
  `${String(usage.inputTokens + usage.outputTokens)} tokens, $${(usage.costMicros / 1_000_000).toFixed(4)}` +
  (outFor === undefined ? '' : `  OUT (${outFor})`)

export async function runServiceKeyCommand(
  command: ServiceKeyCommand,
  { serviceKeys, readKey }: ServiceKeyOperator
): Promise<string> {
  if (command.action === 'list') {
    const keys = await serviceKeys.list()
    return keys.length === 0 ? 'The service has no key.' : keys.map(lineOf).join('\n')
  }
  if (command.action === 'add') {
    const key = (await readKey()).trim()
    if (key === '') throw new Error('No key was given on standard input.')
    const { provider, label, cap, prices } = command
    const added = await serviceKeys.add({ provider, label, key, ...(cap !== undefined && { cap }), prices })
    if (!added.ok) throw new Error(NOT_ADDED[added.error])
    return `The key ${added.value} is added.`
  }
  const done =
    command.action === 'put-back' ? await serviceKeys.putBack(command.id) : await serviceKeys.remove(command.id)
  if (!done) throw new Error('No key has this id.')
  return command.action === 'put-back' ? 'The key is in use again.' : 'The key is removed.'
}
