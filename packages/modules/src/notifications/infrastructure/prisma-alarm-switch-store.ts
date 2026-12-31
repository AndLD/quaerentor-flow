import { ALARM_KIND_IDS, type AlarmKind } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { AlarmSwitchStore, StoredAlarmSwitch } from '../application/alarm-switches.js'

interface Row {
  readonly kind: string
  readonly enabled: boolean
  readonly changedAt: Date
  readonly user: { readonly email: string | null } | null
}

const known = new Set<string>(ALARM_KIND_IDS)

const switchOf = ({ kind, enabled, changedAt, user }: Row): StoredAlarmSwitch => ({
  // A row of a kind that this version does not know is passed over by `all`
  kind: kind as AlarmKind,
  enabled,
  changedAt,
  changedBy: user?.email ?? null
})

const WITH_ADMIN = { user: { select: { email: true } } } as const

export class PrismaAlarmSwitchStore implements AlarmSwitchStore {
  constructor(private readonly database: Database) {}

  async all(): Promise<readonly StoredAlarmSwitch[]> {
    const rows = await this.database.alarmSwitch.findMany({ include: WITH_ADMIN })
    return rows.filter(({ kind }) => known.has(kind)).map(switchOf)
  }

  async off(): Promise<readonly AlarmKind[]> {
    const rows = await this.database.alarmSwitch.findMany({ where: { enabled: false }, select: { kind: true } })
    return rows.map(({ kind }) => kind).filter((kind): kind is AlarmKind => known.has(kind))
  }

  async set(kind: AlarmKind, enabled: boolean, adminId: string, at: Date): Promise<StoredAlarmSwitch> {
    const data = { enabled, changedAt: at, changedBy: adminId }
    return switchOf(
      await this.database.alarmSwitch.upsert({
        where: { kind },
        create: { kind, ...data },
        update: data,
        include: WITH_ADMIN
      })
    )
  }
}
