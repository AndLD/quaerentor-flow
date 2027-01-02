import {
  ALARM_KIND_IDS,
  alarmKindIsOnAtFirst,
  type AlarmKind,
  type AlarmSwitch,
  type AlarmSwitches as AlarmSwitchList
} from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'

/** A switch as it is kept: a kind with none is as it is at first, on but for the few that are off at first. */
export interface StoredAlarmSwitch {
  readonly kind: AlarmKind
  readonly enabled: boolean
  readonly changedAt: Date
  /** The email of the admin who changed it last, while their account exists. */
  readonly changedBy: string | null
}

/** The switches in the store. */
export interface AlarmSwitchStore {
  /** Every switch that was ever set, on or off. */
  all(): Promise<readonly StoredAlarmSwitch[]>
  /** Sets one, by the admin of the id, and answers it. */
  set(kind: AlarmKind, enabled: boolean, adminId: string, at: Date): Promise<StoredAlarmSwitch>
}

/** The token of `AlarmSwitches` among the providers. */
export const ALARM_SWITCHES = Symbol('AlarmSwitches')

const switchOf = ({ kind, enabled, changedAt, changedBy }: StoredAlarmSwitch): AlarmSwitch => ({
  kind,
  enabled,
  changedAt: changedAt.toISOString(),
  changedBy
})

/**
 * The switches of the kinds of message of the alarm chat (I-245). A switch holds a kind's beginning, its reminder and its end together, and holds for
 * the chat alone. Whatever cannot be read leaves the kind on: a message that is told twice is a better mistake than one that is never told.
 */
export class AlarmSwitches {
  constructor(
    private readonly store: AlarmSwitchStore,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  /** Whether the chat is told of the kind; the kind's state at first until an admin sets it, and on when the switches cannot be read. */
  async isOn(kind: AlarmKind): Promise<boolean> {
    try {
      const found = (await this.store.all()).find((each) => each.kind === kind)
      return found?.enabled ?? alarmKindIsOnAtFirst(kind)
    } catch (error) {
      this.log.warn({ error, kind }, 'the switches of the alarm chat could not be read: the kind is sent')
      return true
    }
  }

  /** The names of the kinds that are off, in the order of the list; what the scripts outside the API read. */
  async off(): Promise<readonly AlarmKind[]> {
    const kept = new Map((await this.store.all()).map((each) => [each.kind, each.enabled]))
    return ALARM_KIND_IDS.filter((kind) => !(kept.get(kind) ?? alarmKindIsOnAtFirst(kind)))
  }

  /** Every kind of the list with its switch, in the order of the list. */
  async list(): Promise<AlarmSwitchList> {
    const kept = new Map((await this.store.all()).map((each) => [each.kind, each]))
    return {
      switches: ALARM_KIND_IDS.map((kind) => {
        const found = kept.get(kind)
        return found === undefined
          ? { kind, enabled: alarmKindIsOnAtFirst(kind), changedAt: null, changedBy: null }
          : switchOf(found)
      })
    }
  }

  async set(kind: AlarmKind, enabled: boolean, adminId: string): Promise<AlarmSwitch> {
    return switchOf(await this.store.set(kind, enabled, adminId, this.clock.now()))
  }
}
