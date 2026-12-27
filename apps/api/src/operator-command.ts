import { type Limit, UNLIMITED } from '@quaerentor/contracts'
import { type AccessControl, FIRST_SUPER_ADMIN_REFUSAL } from '@quaerentor/modules/access'
import { ADMISSION_REFUSAL, type ServerAdmission } from '@quaerentor/modules/accounts'
import { RunSampleRefused, type RunSamples } from '@quaerentor/modules/publishing'
import { BOUNDED_LIMITS, LIMIT, type LimitName, type LimitOverride, type UserLimits } from '@quaerentor/modules/plans'
import {
  parseServiceKeyCommand,
  runServiceKeyCommand,
  SERVICE_KEY_COMMAND,
  SERVICE_KEY_USAGE,
  type ServiceKeyCommand,
  type ServiceKeyOperator
} from './service-key-command.js'

// What the person who runs the server does from its command line until the admin area does it (docs/operations/service-deployment.md).

/** The commands, by the word typed. */
export const OPERATOR_COMMAND = {
  StartWaitingList: 'start-waiting-list',
  Admit: 'admit',
  FirstSuperAdmin: 'first-super-admin',
  LandingSample: 'landing-sample'
} as const

/** The options of `admit` that raise a limit, each with the limit it raises. */
export const LIMIT_OPTIONS: Readonly<Record<string, LimitName>> = {
  '--bots': LIMIT.Bots,
  '--topics': LIMIT.TopicsPerBot,
  '--runs-per-day': LIMIT.RunsPer24Hours,
  '--fixed-items': LIMIT.FixedItemsPerBot,
  '--retention-days': LIMIT.RetentionDays,
  '--data-request-tests': LIMIT.DataRequestTestsPerDay,
  // A number alone: the limit has no unlimited, and a number out of its bounds is refused when the limits are raised (I-227)
  '--sentence-length': LIMIT.SentenceLength,
  // The same: a number alone, within its bounds (task 22.5)
  '--guests-per-bot': LIMIT.GuestsPerBot
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const USAGE = `usage: operator start-waiting-list
       operator admit <email> [${Object.keys(LIMIT_OPTIONS).join(' <n|unlimited>] [')} <n|unlimited>]
       operator first-super-admin <email>
       operator landing-sample <run id>
${SERVICE_KEY_USAGE}`

export type OperatorCommand =
  | { readonly name: typeof OPERATOR_COMMAND.StartWaitingList }
  | { readonly name: typeof OPERATOR_COMMAND.Admit; readonly email: string; readonly limits: LimitOverride }
  | { readonly name: typeof OPERATOR_COMMAND.FirstSuperAdmin; readonly email: string }
  | { readonly name: typeof OPERATOR_COMMAND.LandingSample; readonly runId: string }
  | ({ readonly name: typeof SERVICE_KEY_COMMAND } & ServiceKeyCommand)

/** A command line that says no command. */
export class UsageError extends Error {
  constructor() {
    super(USAGE)
    this.name = 'UsageError'
  }
}

export function parseOperatorCommand(args: readonly string[]): OperatorCommand {
  const [name, email, ...options] = args
  if (name === SERVICE_KEY_COMMAND) {
    const command = parseServiceKeyCommand(args.slice(1))
    if (command === null) throw new UsageError()
    return { name, ...command }
  }
  if (name === OPERATOR_COMMAND.LandingSample && email !== undefined && UUID.test(email) && args.length === 2) {
    return { name, runId: email }
  }
  if (name === OPERATOR_COMMAND.StartWaitingList && args.length === 1) return { name }
  if (name === OPERATOR_COMMAND.FirstSuperAdmin && email?.includes('@') === true && args.length === 2) {
    return { name, email }
  }
  if (name !== OPERATOR_COMMAND.Admit || !email?.includes('@') || options.length % 2 !== 0) throw new UsageError()
  // Whether each value is a possible limit of its name is decided where the limits are raised
  const limits: Partial<Record<LimitName, Limit>> = {}
  for (let index = 0; index < options.length; index += 2) {
    const limit = LIMIT_OPTIONS[options[index] ?? '']
    const value = options[index + 1] ?? ''
    if (limit === undefined || !(value === UNLIMITED || /^\d{1,9}$/.test(value))) throw new UsageError()
    if (value === UNLIMITED && BOUNDED_LIMITS[limit] !== undefined) throw new UsageError()
    limits[limit] = value === UNLIMITED ? UNLIMITED : Number(value)
  }
  return { name, email, limits: limits as LimitOverride }
}

export interface Operator extends ServiceKeyOperator {
  readonly admission: Pick<ServerAdmission, 'startWithWaitingList' | 'admit'>
  readonly limits: Pick<UserLimits, 'setOverride' | 'limitsOf'>
  readonly access: Pick<AccessControl, 'firstSuperAdmin'>
  readonly samples: Pick<RunSamples, 'of'>
}

const SUPER_ADMIN_REFUSED: Readonly<Record<string, string>> = {
  [FIRST_SUPER_ADMIN_REFUSAL.Exists]:
    'A super-admin exists already: only an admin gives the role now, in the admin area.',
  [FIRST_SUPER_ADMIN_REFUSAL.NoUser]: 'No account has this email: the person signs up and signs in once first.',
  [FIRST_SUPER_ADMIN_REFUSAL.Several]: 'More than one account has this email.'
}

/** Does the command and returns what to tell; throws when there is no one account to let in. */
export async function runOperatorCommand(command: OperatorCommand, operator: Operator): Promise<string> {
  if (command.name === SERVICE_KEY_COMMAND) return runServiceKeyCommand(command, operator)
  const { admission, limits, access } = operator
  if (command.name === OPERATOR_COMMAND.LandingSample) {
    try {
      // The entry of the landing page's `sample-posts.json` under the example's name and the language it names
      return JSON.stringify(await operator.samples.of(command.runId), null, 2)
    } catch (error) {
      throw error instanceof RunSampleRefused ? new Error(error.message) : error
    }
  }
  if (command.name === OPERATOR_COMMAND.FirstSuperAdmin) {
    // The answer names the account by its id only: what the command prints may end in a log
    const made = await access.firstSuperAdmin(command.email)
    if (!made.ok) throw new Error(SUPER_ADMIN_REFUSED[made.error])
    return `Account ${made.value.id} is the super-admin.`
  }
  if (command.name === OPERATOR_COMMAND.StartWaitingList) {
    return (await admission.startWithWaitingList())
      ? 'The waiting list is on: every new person waits to be let in.'
      : 'The sign-up’s switches were set before and are left as they are.'
  }
  const admitted = await admission.admit(command.email)
  if (admitted.refusal !== undefined) {
    throw new Error(
      admitted.refusal === ADMISSION_REFUSAL.None
        ? 'No account has this email: the person signs up and signs in once first.'
        : 'More than one account has this email.'
    )
  }
  // The limits given replace what was raised for the account before; with none given, that stays
  if (Object.keys(command.limits).length > 0) {
    const raised = await limits.setOverride(admitted.id, command.limits)
    if (!raised.ok) throw new Error(`The limits were not raised: ${raised.error}`)
  }
  const state = admitted.approved ? 'was let in and is told by email' : 'was in already'
  const now = Object.entries(await limits.limitsOf(admitted.id))
    .map(([limit, value]) => `${limit} ${String(value)}`)
    .join(', ')
  return `Account ${admitted.id} ${state}. Its limits: ${now}.`
}
