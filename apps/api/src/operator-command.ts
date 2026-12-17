import { ADMISSION_REFUSAL, type ServerAdmission } from '@quaerentor/modules/accounts'
import { LIMIT, type LimitName, type LimitOverride, type UserLimits } from '@quaerentor/modules/plans'

// What the person who runs the server does from its command line until the admin area does it (docs/operations/service-deployment.md).

/** The commands, by the word typed. */
export const OPERATOR_COMMAND = { StartWaitingList: 'start-waiting-list', Admit: 'admit' } as const

/** The options of `admit` that raise a limit, each with the limit it raises. */
export const LIMIT_OPTIONS: Readonly<Record<string, LimitName>> = {
  '--bots': LIMIT.Bots,
  '--topics': LIMIT.TopicsPerBot,
  '--runs-per-day': LIMIT.RunsPer24Hours,
  '--fixed-items': LIMIT.FixedItemsPerBot,
  '--retention-days': LIMIT.RetentionDays
}

export const USAGE = `usage: operator start-waiting-list
       operator admit <email> [${Object.keys(LIMIT_OPTIONS).join(' <n>] [')} <n>]`

export type OperatorCommand =
  | { readonly name: typeof OPERATOR_COMMAND.StartWaitingList }
  | { readonly name: typeof OPERATOR_COMMAND.Admit; readonly email: string; readonly limits: LimitOverride }

/** A command line that says no command. */
export class UsageError extends Error {
  constructor() {
    super(USAGE)
    this.name = 'UsageError'
  }
}

export function parseOperatorCommand(args: readonly string[]): OperatorCommand {
  const [name, email, ...options] = args
  if (name === OPERATOR_COMMAND.StartWaitingList && args.length === 1) return { name }
  if (name !== OPERATOR_COMMAND.Admit || !email?.includes('@') || options.length % 2 !== 0) throw new UsageError()
  const limits: Partial<Record<LimitName, number>> = {}
  for (let index = 0; index < options.length; index += 2) {
    const limit = LIMIT_OPTIONS[options[index] ?? '']
    const value = options[index + 1] ?? ''
    if (limit === undefined || !/^\d{1,9}$/.test(value)) throw new UsageError()
    limits[limit] = Number(value)
  }
  return { name, email, limits }
}

export interface Operator {
  readonly admission: Pick<ServerAdmission, 'startWithWaitingList' | 'admit'>
  readonly limits: Pick<UserLimits, 'setOverride' | 'limitsOf'>
}

/** Does the command and returns what to tell; throws when there is no one account to let in. */
export async function runOperatorCommand(command: OperatorCommand, { admission, limits }: Operator): Promise<string> {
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
  const state = admitted.approved ? 'was let in' : 'was in already'
  const now = Object.entries(await limits.limitsOf(admitted.id))
    .map(([limit, value]) => `${limit} ${String(value)}`)
    .join(', ')
  return `Account ${admitted.id} ${state}. Its limits: ${now}.`
}
