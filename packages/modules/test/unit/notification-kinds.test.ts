import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NOTIFICATION_KIND, type NotificationKind } from '@quaerentor/kernel'

// Every kind of the specification's notifications has a sender in the code, a sender outside it, or a task of the plan that will send it.

const root = join(process.cwd(), '../..')
const sources = join(process.cwd(), 'src')
/** The words and the audiences of the kinds name them without sending them. */
const NO_SENDERS = ['notifications/application/alarms.ts', 'notifications/application/audience.ts']

/** What the server's watch and the deployment tell the alarm chat (16.3, 16.4): not sent twice, so no code of the service sends it. */
const SERVER_TELLS: readonly NotificationKind[] = [
  NOTIFICATION_KIND.ServiceDown,
  NOTIFICATION_KIND.BackupFailed,
  NOTIFICATION_KIND.DomainEnding,
  NOTIFICATION_KIND.ResourceNearLimit,
  NOTIFICATION_KIND.ServerWantsRestart,
  NOTIFICATION_KIND.Deployed,
  NOTIFICATION_KIND.DeploymentFailed
]

/** The task or issue that will send each of the others; its entry goes when the sender is written. */
const SENT_BY: Partial<Record<NotificationKind, string>> = {
  [NOTIFICATION_KIND.SourceApproved]: '13.13',
  [NOTIFICATION_KIND.SourceRejected]: '13.13',
  [NOTIFICATION_KIND.DataRequestBlocked]: '13.10',
  [NOTIFICATION_KIND.TermsChanged]: '14.10',
  [NOTIFICATION_KIND.MaintenanceAnnounced]: '14.6',
  [NOTIFICATION_KIND.MaintenanceStarted]: '14.6',
  [NOTIFICATION_KIND.MaintenanceEnded]: '14.6',
  [NOTIFICATION_KIND.MaintenanceCancelled]: '14.6',
  [NOTIFICATION_KIND.DeletionReminder]: '15.5',
  [NOTIFICATION_KIND.EmailBouncesRising]: '15.5',
  [NOTIFICATION_KIND.Incident]: '18.3',
  [NOTIFICATION_KIND.ProblemReplied]: '18.6',
  [NOTIFICATION_KIND.BotInvitation]: '22.5',
  [NOTIFICATION_KIND.BotInvitationAnswered]: '22.5',
  [NOTIFICATION_KIND.BotAccessChanged]: '22.5',
  [NOTIFICATION_KIND.FailedSignIns]: 'I-105'
}

const sent = (): Set<string> => {
  const names = new Set<string>()
  for (const file of readdirSync(sources, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts') || file.startsWith('generated') || NO_SENDERS.includes(file)) continue
    for (const [, name] of readFileSync(join(sources, file), 'utf8').matchAll(/NOTIFICATION_KIND\.(\w+)/g)) {
      names.add(name ?? '')
    }
  }
  return names
}

/** The file of a task of a phase, or of an issue of the queue, or of one that was archived. */
function fileOf(id: string): string | undefined {
  const plan = join(root, 'docs/development-plan')
  const phases = readdirSync(join(plan, 'phases')).map((phase) => join(plan, 'phases', phase))
  return [...phases, join(plan, 'issues'), join(plan, 'issues/archived')]
    .map((folder) => join(folder, `${id}.md`))
    .find((path) => existsSync(path))
}

describe('the kinds of notifications', () => {
  const senders = sent()
  const kinds = Object.entries(NOTIFICATION_KIND)

  it('each have a sender in the service or outside it, or a task that will send them', () => {
    const silent = kinds.filter(
      ([name, kind]) => !senders.has(name) && !SERVER_TELLS.includes(kind) && SENT_BY[kind] === undefined
    )

    expect(silent.map(([, kind]) => kind)).toEqual([])
  })

  it('name a task only while nothing sends them, and a task that is in the plan and not done', () => {
    const sentNow = kinds.filter(([name, kind]) => senders.has(name) && SENT_BY[kind] !== undefined)
    const lost = Object.values(SENT_BY).filter((id) => {
      const file = fileOf(id)
      return file === undefined || readFileSync(file, 'utf8').includes('**Status:** ✅')
    })

    expect([sentNow.map(([, kind]) => kind), lost]).toEqual([[], []])
  })
})
