import type { AlarmKind } from '@quaerentor/contracts'
import { type Notice, NOTIFICATION_KIND, type NotificationKind } from '@quaerentor/kernel'

/** The colour of a message's severity (the product's alarm chat). */
const CIRCLE = { red: '🔴', yellow: '🟡', green: '🟢', blue: '🔵' } as const

interface Alarm {
  /** Its kind in the list of the contracts, which its switch is named by. */
  readonly kind: AlarmKind
  readonly circle: string
  readonly subject: string
  readonly words: (params: Readonly<Record<string, string | number>>) => string
  /** What is well again, for an alarm that ends. */
  readonly well?: (params: Readonly<Record<string, string | number>>) => string
}

/** The admins' events that cannot wait (the product's notifications, "For the admins"); every other one stays in the website. */
const ALARMS: Partial<Record<NotificationKind, Alarm>> = {
  [NOTIFICATION_KIND.WaitlistJoined]: {
    kind: 'waitlist_joined',
    circle: CIRCLE.blue,
    subject: '👤',
    words: () => 'A person joined the waiting list.'
  },
  [NOTIFICATION_KIND.UserCapReached]: {
    kind: 'user_cap_reached',
    circle: CIRCLE.blue,
    subject: '👤',
    words: () => 'The cap of users is reached.',
    well: () => 'The cap of users has room again.'
  },
  [NOTIFICATION_KIND.RunsFailingInARow]: {
    kind: 'runs_failing',
    circle: CIRCLE.yellow,
    subject: '🤖',
    words: () => 'The scheduled runs of a bot failed in a row, and the bot is paused.'
  },
  [NOTIFICATION_KIND.RolesChanged]: {
    kind: 'roles_changed',
    circle: CIRCLE.yellow,
    subject: '🔑',
    words: () => 'A role of the admin area was given or taken.'
  },
  [NOTIFICATION_KIND.SubscriptionsRepaired]: {
    kind: 'subscriptions_repaired',
    circle: CIRCLE.yellow,
    subject: '💳',
    words: ({ repaired, serviceOnly, gatewayOnly }) =>
      `The daily comparison with the payment gateway: ${String(repaired)} subscriptions brought to its state, ${String(serviceOnly)} known to the service only, ${String(gatewayOnly)} known to the gateway only.`
  },
  [NOTIFICATION_KIND.EmailsCountHigh]: {
    kind: 'emails_count_high',
    circle: CIRCLE.yellow,
    subject: '✉️',
    words: ({ count, limit, provider }) =>
      `The emails of this month passed ${String(limit)}: ${String(count)} were given to ${String(provider)}.`
  },
  [NOTIFICATION_KIND.FreeTierNearLimit]: {
    kind: 'free_tier_near_limit',
    circle: CIRCLE.yellow,
    subject: '📦',
    words: ({ resource, percent }) => `The free tier's ${String(resource)} is ${String(percent)}% used.`,
    well: ({ resource }) => `The free tier's ${String(resource)} has room again.`
  },
  [NOTIFICATION_KIND.JobsPilingUp]: {
    kind: 'jobs_piling_up',
    circle: CIRCLE.yellow,
    subject: '📥',
    words: ({ failed }) => `${String(failed)} failed jobs wait in the queues.`,
    well: () => 'The failed jobs of the queues are few again.'
  },
  [NOTIFICATION_KIND.BotUnreadable]: {
    kind: 'bot_unreadable',
    circle: CIRCLE.yellow,
    subject: '🤖',
    words: ({ botId }) =>
      `The stored settings of the bot ${String(botId)} cannot be read by this version of the service: the bot has no schedule and no retention until they can.`
  },
  [NOTIFICATION_KIND.ServiceCheckFailed]: {
    kind: 'service_check_failed',
    circle: CIRCLE.red,
    subject: '🗝️',
    words: ({ name }) => `The service's ${String(name)} failed its check.`,
    well: ({ name }) => `The service's ${String(name)} passes its check again.`
  },
  [NOTIFICATION_KIND.ServiceKeyNearCap]: {
    kind: 'service_key_near_cap',
    circle: CIRCLE.yellow,
    subject: '🗝️',
    words: ({ name, percent }) => `The service's ${String(name)} has used ${String(percent)}% of its cap.`,
    well: ({ name }) => `The service's ${String(name)} is below its cap's warning again.`
  },
  [NOTIFICATION_KIND.ServiceKeySpent]: {
    kind: 'service_key_spent',
    circle: CIRCLE.red,
    subject: '🗝️',
    words: ({ name }) => `The service's ${String(name)} has used its whole cap.`,
    well: ({ name }) => `The service's ${String(name)} has room again.`
  },
  [NOTIFICATION_KIND.RunnerDown]: {
    kind: 'runner_down',
    circle: CIRCLE.red,
    subject: '⚙️',
    words: ({ group }) => `The runner group ${String(group)} has no runner.`,
    well: ({ group }) => `The runner group ${String(group)} has a runner again.`
  }
}

/** The chat's message of an event, or none for one that can wait. No name and no email of a person goes to the chat. */
export function alarmOf({ kind, params = {} }: Notice): string | undefined {
  const alarm = ALARMS[kind]
  return alarm === undefined ? undefined : `${alarm.circle} ${alarm.subject} ${alarm.words(params)}`
}

export function endedAlarmOf({ kind, params = {} }: Notice): string | undefined {
  const alarm = ALARMS[kind]
  return alarm?.well === undefined ? undefined : `${CIRCLE.green} ${alarm.subject} ${alarm.well(params)}`
}

/** The kind of the list of the alarm chat that a notice goes by, or none for a notice that is never told in the chat. */
export function alarmKindOfNotice({ kind }: Notice): AlarmKind | undefined {
  return ALARMS[kind]?.kind
}

/** The kinds that the API sends, one for each notice that the chat is told of: a test holds them to the list of the contracts. */
export const API_ALARM_KINDS: readonly AlarmKind[] = Object.values(ALARMS).map(({ kind }) => kind)
