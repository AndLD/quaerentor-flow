import { type Notice, NOTIFICATION_KIND, type NotificationKind } from '@quaerentor/kernel'

/** The colour of a message's severity (the product's alarm chat). */
const CIRCLE = { red: '🔴', yellow: '🟡', green: '🟢', blue: '🔵' } as const

interface Alarm {
  readonly circle: string
  readonly subject: string
  readonly words: (params: Readonly<Record<string, string | number>>) => string
  /** What is well again, for an alarm that ends. */
  readonly well?: (params: Readonly<Record<string, string | number>>) => string
}

/** The admins' events that cannot wait (the product's notifications, "For the admins"); every other one stays in the website. */
const ALARMS: Partial<Record<NotificationKind, Alarm>> = {
  [NOTIFICATION_KIND.WaitlistJoined]: {
    circle: CIRCLE.blue,
    subject: '👤',
    words: () => 'A person joined the waiting list.'
  },
  [NOTIFICATION_KIND.UserCapReached]: {
    circle: CIRCLE.blue,
    subject: '👤',
    words: () => 'The cap of users is reached.',
    well: () => 'The cap of users has room again.'
  },
  [NOTIFICATION_KIND.RunsFailingInARow]: {
    circle: CIRCLE.yellow,
    subject: '🤖',
    words: () => 'The scheduled runs of a bot failed in a row, and the bot is paused.'
  },
  [NOTIFICATION_KIND.RolesChanged]: {
    circle: CIRCLE.yellow,
    subject: '🔑',
    words: () => 'A role of the admin area was given or taken.'
  },
  [NOTIFICATION_KIND.FreeTierNearLimit]: {
    circle: CIRCLE.yellow,
    subject: '📦',
    words: ({ resource, percent }) => `The free tier's ${String(resource)} is ${String(percent)}% used.`,
    well: ({ resource }) => `The free tier's ${String(resource)} has room again.`
  },
  [NOTIFICATION_KIND.JobsPilingUp]: {
    circle: CIRCLE.yellow,
    subject: '📥',
    words: ({ failed }) => `${String(failed)} failed jobs wait in the queues.`,
    well: () => 'The failed jobs of the queues are few again.'
  },
  [NOTIFICATION_KIND.BotUnreadable]: {
    circle: CIRCLE.yellow,
    subject: '🤖',
    words: ({ botId }) =>
      `The stored settings of the bot ${String(botId)} cannot be read by this version of the service: the bot has no schedule and no retention until they can.`
  },
  [NOTIFICATION_KIND.ServiceCheckFailed]: {
    circle: CIRCLE.red,
    subject: '🗝️',
    words: ({ name }) => `The service's ${String(name)} failed its check.`,
    well: ({ name }) => `The service's ${String(name)} passes its check again.`
  },
  [NOTIFICATION_KIND.ServiceKeyNearCap]: {
    circle: CIRCLE.yellow,
    subject: '🗝️',
    words: ({ name, percent }) => `The service's ${String(name)} has used ${String(percent)}% of its cap.`,
    well: ({ name }) => `The service's ${String(name)} is below its cap's warning again.`
  },
  [NOTIFICATION_KIND.ServiceKeySpent]: {
    circle: CIRCLE.red,
    subject: '🗝️',
    words: ({ name }) => `The service's ${String(name)} has used its whole cap.`,
    well: ({ name }) => `The service's ${String(name)} has room again.`
  },
  [NOTIFICATION_KIND.RunnerDown]: {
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
