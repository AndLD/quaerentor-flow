import { INCIDENT_SEVERITY, type AlarmKind, type IncidentSeverity } from '@quaerentor/contracts'
import { type Notice, NOTIFICATION_KIND, type NotificationKind, TOLD_BY_OWN_KIND } from '@quaerentor/kernel'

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
  /** The page of the admin area the message leads to, with no language; the admin area's own page when none. */
  readonly path?: (params: Readonly<Record<string, string | number>>) => string | undefined
}

/** The kind of the chat of each severity of an incident, and what its circle is. */
const INCIDENT_ALARM: Readonly<Record<IncidentSeverity, { kind: AlarmKind; circle: string }>> = {
  [INCIDENT_SEVERITY.Critical]: { kind: 'incident_critical', circle: CIRCLE.red },
  [INCIDENT_SEVERITY.High]: { kind: 'incident_high', circle: CIRCLE.yellow },
  [INCIDENT_SEVERITY.Medium]: { kind: 'incident_medium', circle: CIRCLE.yellow },
  [INCIDENT_SEVERITY.Low]: { kind: 'incident_low', circle: CIRCLE.blue }
}

const isSeverity = (value: unknown): value is IncidentSeverity =>
  typeof value === 'string' && Object.hasOwn(INCIDENT_ALARM, value)

/**
 * The alarm of an incident, by its severity (task 18.5). It says where and what failed by the class of the error and the place, never the text of an
 * error, a name or an email; Sentry's event, when it has one, helps to find it. None when a kind of its own tells of the event already.
 */
function incidentAlarmOf(params: Readonly<Record<string, string | number>>): Alarm | undefined {
  const { severity, source, kind, place, users, sentry, incidentId } = params
  if (!isSeverity(severity) || params.told === TOLD_BY_OWN_KIND.told) return undefined
  const { kind: alarmKind, circle } = INCIDENT_ALARM[severity]
  const what = `${String(source)} ${String(kind)} at ${String(place)}`
  const hit = typeof users === 'number' && users > 0 ? `, ${String(users)} users hit` : ''
  const event = sentry === undefined ? '' : ` Sentry: ${String(sentry)}.`
  return {
    kind: alarmKind,
    circle,
    subject: '🛟',
    words: () => `A ${severity} incident: ${what}${hit}.${event}`,
    well: () => `The ${severity} incident is closed: ${what}.`,
    path: () => (typeof incidentId === 'string' ? `/admin/support/incidents/${incidentId}` : undefined)
  }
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
  [NOTIFICATION_KIND.ReportCreated]: {
    kind: 'report_new',
    circle: CIRCLE.blue,
    subject: '🛟',
    words: ({ kind }) => `A user sent a new report: ${String(kind)}.`,
    path: ({ reportId }) => (typeof reportId === 'string' ? `/admin/support/reports/${reportId}` : undefined)
  },
  [NOTIFICATION_KIND.RunnerDown]: {
    kind: 'runner_down',
    circle: CIRCLE.red,
    subject: '⚙️',
    words: ({ group }) => `The runner group ${String(group)} has no runner.`,
    well: ({ group }) => `The runner group ${String(group)} has a runner again.`
  }
}

const paramsOf = ({ params = {} }: Notice): Readonly<Record<string, string | number>> => params

const alarmFor = (notice: Notice): Alarm | undefined =>
  notice.kind === NOTIFICATION_KIND.Incident ? incidentAlarmOf(paramsOf(notice)) : ALARMS[notice.kind]

/** The chat's message of an event, or none for one that can wait. No name and no email of a person goes to the chat. */
export function alarmOf(notice: Notice): string | undefined {
  const alarm = alarmFor(notice)
  return alarm === undefined ? undefined : `${alarm.circle} ${alarm.subject} ${alarm.words(paramsOf(notice))}`
}

export function endedAlarmOf(notice: Notice): string | undefined {
  const alarm = alarmFor(notice)
  return alarm?.well === undefined ? undefined : `${CIRCLE.green} ${alarm.subject} ${alarm.well(paramsOf(notice))}`
}

/** The kind of the list of the alarm chat that a notice goes by, or none for a notice that is never told in the chat. */
export function alarmKindOfNotice(notice: Notice): AlarmKind | undefined {
  return alarmFor(notice)?.kind
}

/** The page of the admin area that the notice's message leads to, with no language, or none for the admin area's own page. */
export function alarmPathOfNotice(notice: Notice): string | undefined {
  return alarmFor(notice)?.path?.(paramsOf(notice))
}

/** The kinds that the API sends, one for each notice that the chat is told of: a test holds them to the list of the contracts. */
export const API_ALARM_KINDS: readonly AlarmKind[] = [
  ...Object.values(ALARMS).map(({ kind }) => kind),
  ...Object.values(INCIDENT_ALARM).map(({ kind }) => kind)
]
