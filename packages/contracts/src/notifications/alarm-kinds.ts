import { z } from 'zod'

// The one list of the kinds of message that go to the admins' alarm chat (I-245). A sender with a message that has no kind here cannot
// send it, and an admin with the permission `alarms.manage` switches each kind on or off in the admin area.

/** Who sends a kind: the API (the queue `alarms`), the server's own scripts, or the watch from outside (`site-watch.yml`, on GitHub). */
export const ALARM_SENDER = { Api: 'api', Server: 'server', Watch: 'watch' } as const
export type AlarmSender = (typeof ALARM_SENDER)[keyof typeof ALARM_SENDER]

/** What a kind is about: the page of the admin area groups the kinds by it, in this order. */
export const ALARM_SUBJECT = {
  People: 'people',
  Bots: 'bots',
  Keys: 'keys',
  Capacity: 'capacity',
  Server: 'server',
  Deployment: 'deployment',
  Website: 'website',
  Support: 'support'
} as const
export type AlarmSubject = (typeof ALARM_SUBJECT)[keyof typeof ALARM_SUBJECT]

/** How serious a kind is, at its worst: red asks for a confirmation before it is switched off, since what it tells would go unheard. */
export const ALARM_SEVERITY = { Red: 'red', Yellow: 'yellow', Blue: 'blue' } as const
export type AlarmSeverity = (typeof ALARM_SEVERITY)[keyof typeof ALARM_SEVERITY]

const SENDER = ALARM_SENDER
const SUBJECT = ALARM_SUBJECT
const SEVERITY = ALARM_SEVERITY

/**
 * Every kind: its name (lower case and underscores, which the scripts spell the same), its sender, its subject and its severity at the worst, and
 * whether the kind ends (its green message). A switch holds the kind's beginning, its reminder and its end together. The words of each kind, for the
 * page, are the website's texts of the same name in every language.
 */
export const ALARM_KINDS = [
  { id: 'waitlist_joined', sender: SENDER.Api, subject: SUBJECT.People, severity: SEVERITY.Blue, ends: false },
  { id: 'user_cap_reached', sender: SENDER.Api, subject: SUBJECT.People, severity: SEVERITY.Blue, ends: true },
  { id: 'roles_changed', sender: SENDER.Api, subject: SUBJECT.People, severity: SEVERITY.Yellow, ends: false },
  {
    id: 'subscriptions_repaired',
    sender: SENDER.Api,
    subject: SUBJECT.People,
    severity: SEVERITY.Yellow,
    ends: false
  },
  { id: 'emails_count_high', sender: SENDER.Api, subject: SUBJECT.Capacity, severity: SEVERITY.Yellow, ends: false },
  { id: 'runs_failing', sender: SENDER.Api, subject: SUBJECT.Bots, severity: SEVERITY.Yellow, ends: false },
  { id: 'bot_unreadable', sender: SENDER.Api, subject: SUBJECT.Bots, severity: SEVERITY.Yellow, ends: false },
  { id: 'service_check_failed', sender: SENDER.Api, subject: SUBJECT.Keys, severity: SEVERITY.Red, ends: true },
  { id: 'service_key_near_cap', sender: SENDER.Api, subject: SUBJECT.Keys, severity: SEVERITY.Yellow, ends: true },
  { id: 'service_key_spent', sender: SENDER.Api, subject: SUBJECT.Keys, severity: SEVERITY.Red, ends: true },
  { id: 'runner_down', sender: SENDER.Api, subject: SUBJECT.Capacity, severity: SEVERITY.Red, ends: true },
  { id: 'jobs_piling_up', sender: SENDER.Api, subject: SUBJECT.Capacity, severity: SEVERITY.Yellow, ends: true },
  { id: 'free_tier_near_limit', sender: SENDER.Api, subject: SUBJECT.Capacity, severity: SEVERITY.Yellow, ends: true },
  { id: 'services_down', sender: SENDER.Server, subject: SUBJECT.Server, severity: SEVERITY.Red, ends: true },
  { id: 'backup_late', sender: SENDER.Server, subject: SUBJECT.Server, severity: SEVERITY.Yellow, ends: true },
  { id: 'backup_failed', sender: SENDER.Server, subject: SUBJECT.Server, severity: SEVERITY.Yellow, ends: false },
  { id: 'disk_full', sender: SENDER.Server, subject: SUBJECT.Server, severity: SEVERITY.Red, ends: true },
  { id: 'certificate_ending', sender: SENDER.Server, subject: SUBJECT.Website, severity: SEVERITY.Red, ends: true },
  { id: 'domain_ending', sender: SENDER.Server, subject: SUBJECT.Website, severity: SEVERITY.Red, ends: true },
  { id: 'restart_wanted', sender: SENDER.Server, subject: SUBJECT.Server, severity: SEVERITY.Yellow, ends: true },
  { id: 'deployed', sender: SENDER.Server, subject: SUBJECT.Deployment, severity: SEVERITY.Blue, ends: false },
  { id: 'deployment_failed', sender: SENDER.Server, subject: SUBJECT.Deployment, severity: SEVERITY.Red, ends: false },
  {
    id: 'deployment_taken_back',
    sender: SENDER.Server,
    subject: SUBJECT.Deployment,
    severity: SEVERITY.Blue,
    ends: false
  },
  { id: 'site_not_answering', sender: SENDER.Watch, subject: SUBJECT.Website, severity: SEVERITY.Red, ends: true },
  // The support (task 18.5): one kind for each severity of an incident, which ends in green when the incident closes, and one for a new report
  { id: 'incident_critical', sender: SENDER.Api, subject: SUBJECT.Support, severity: SEVERITY.Red, ends: true },
  { id: 'incident_high', sender: SENDER.Api, subject: SUBJECT.Support, severity: SEVERITY.Yellow, ends: true },
  { id: 'incident_medium', sender: SENDER.Api, subject: SUBJECT.Support, severity: SEVERITY.Yellow, ends: true },
  { id: 'incident_low', sender: SENDER.Api, subject: SUBJECT.Support, severity: SEVERITY.Blue, ends: true },
  { id: 'report_new', sender: SENDER.Api, subject: SUBJECT.Support, severity: SEVERITY.Blue, ends: false }
] as const

export type AlarmKind = (typeof ALARM_KINDS)[number]['id']

/** The kinds that are off until an admin switches them on: the medium and the low incidents stay on the admin page at first. Every other kind is on. */
export const ALARM_KINDS_OFF_AT_FIRST: readonly AlarmKind[] = ['incident_medium', 'incident_low']

/** Whether a kind that no admin ever switched is on: the switch's own state is the admin's word, once it is given. */
export const alarmKindIsOnAtFirst = (id: AlarmKind): boolean => !ALARM_KINDS_OFF_AT_FIRST.includes(id)

/** The name of every kind, in the order of the list. */
export const ALARM_KIND_IDS = ALARM_KINDS.map(({ id }) => id) as readonly AlarmKind[]

export type AlarmKindEntry = (typeof ALARM_KINDS)[number]

export const alarmKindSchema = z.enum(ALARM_KIND_IDS as [AlarmKind, ...AlarmKind[]])

/** The entry of a kind. */
export function alarmKindOf(id: AlarmKind): AlarmKindEntry {
  const found = ALARM_KINDS.find((kind) => kind.id === id)
  if (found === undefined) throw new Error(`No kind of alarm is named ${id}`)
  return found
}

/** One kind with its switch, as the admin area shows it: who changed it last and when are none for a kind that was never touched. */
export const alarmSwitchSchema = z.object({
  kind: alarmKindSchema,
  enabled: z.boolean(),
  changedAt: z.iso.datetime().nullable(),
  /** The email of the admin who changed it last, while their account exists. */
  changedBy: z.string().nullable()
})

/** Every kind of the list with its switch, in the order of the list. */
export const alarmSwitchesSchema = z.object({ switches: z.array(alarmSwitchSchema) })

/** The change of one switch. */
export const setAlarmSwitchSchema = z.strictObject({ enabled: z.boolean() })

/** The kinds that are off, for the senders outside the API: the names alone, nothing secret, and the answer opens nothing else. */
export const alarmSwitchesOffSchema = z.object({ off: z.array(alarmKindSchema) })

export type AlarmSwitch = z.infer<typeof alarmSwitchSchema>
export type AlarmSwitches = z.infer<typeof alarmSwitchesSchema>
export type SetAlarmSwitch = z.infer<typeof setAlarmSwitchSchema>
export type AlarmSwitchesOff = z.infer<typeof alarmSwitchesOffSchema>
