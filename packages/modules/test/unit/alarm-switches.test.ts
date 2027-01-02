import { jest } from '@jest/globals'
import {
  ALARM_KIND_IDS,
  ALARM_KINDS_OFF_AT_FIRST,
  ALARM_KINDS,
  ALARM_SENDER,
  ALARM_SEVERITY,
  type AlarmKind,
  alarmKindOf
} from '@quaerentor/contracts'
import { type Logger, type Notice, NOTIFICATION_KIND } from '@quaerentor/kernel'
import {
  AlarmSwitches,
  type AlarmSwitchStore,
  type StoredAlarmSwitch
} from '../../src/notifications/application/alarm-switches.js'
import {
  alarmKindOfNotice,
  alarmOf,
  API_ALARM_KINDS,
  endedAlarmOf
} from '../../src/notifications/application/alarms.js'
import { Notifications } from '../../src/notifications/application/notifications.js'
import { everyoneWants, MemoryNotifications, noMail } from '../support/notifications/memory-notifications.js'

const ADMIN = '00000000-0000-4000-8000-0000000000a1'

/** The store of the switches in memory; `broken` makes every read fail. */
class MemorySwitches implements AlarmSwitchStore {
  readonly rows = new Map<AlarmKind, StoredAlarmSwitch>()
  broken = false

  all(): Promise<readonly StoredAlarmSwitch[]> {
    return this.broken ? Promise.reject(new Error('the store is away')) : Promise.resolve([...this.rows.values()])
  }

  set(kind: AlarmKind, enabled: boolean, _adminId: string, at: Date): Promise<StoredAlarmSwitch> {
    const row = { kind, enabled, changedAt: at, changedBy: 'ann@example.com' }
    this.rows.set(kind, row)
    return Promise.resolve(row)
  }
}

const quiet = (): { log: Logger; warned: jest.Mock } => {
  const warned = jest.fn()
  return { log: { debug: jest.fn(), info: jest.fn(), warn: warned, error: jest.fn() }, warned }
}

function switchesOver(store = new MemorySwitches()): {
  switches: AlarmSwitches
  store: MemorySwitches
  warned: jest.Mock
} {
  const { log, warned } = quiet()
  return { switches: new AlarmSwitches(store, { now: () => new Date('2027-01-08T10:00:00.000Z') }, log), store, warned }
}

describe('the list of the kinds of the alarm chat', () => {
  it('names each kind once, in lower case and underscores, which the scripts spell the same', () => {
    expect(new Set(ALARM_KIND_IDS).size).toBe(ALARM_KIND_IDS.length)
    for (const id of ALARM_KIND_IDS) expect(id).toMatch(/^[a-z]+(_[a-z]+)*$/)
  })

  it('gives the API the kinds that it sends, exactly: one for each notice of the chat, and no kind of the list that the API never sends', () => {
    const listed = ALARM_KINDS.filter(({ sender }) => sender === ALARM_SENDER.Api).map(({ id }) => id)

    expect([...API_ALARM_KINDS].sort()).toEqual([...listed].sort())
    expect(new Set(API_ALARM_KINDS).size).toBe(API_ALARM_KINDS.length)
  })

  it('holds the words of the API to the list: each kind has its circle for its severity, and ends only when the words of its end exist', () => {
    const circle = { [ALARM_SEVERITY.Red]: '🔴', [ALARM_SEVERITY.Yellow]: '🟡', [ALARM_SEVERITY.Blue]: '🔵' }
    for (const kind of Object.values(NOTIFICATION_KIND)) {
      const notice: Notice = {
        kind,
        params: { resource: 'x', percent: 80, failed: 3, name: 'k', group: 'g', botId: 'b' }
      }
      const id = alarmKindOfNotice(notice)
      if (id === undefined) {
        expect(alarmOf(notice)).toBeUndefined()
        continue
      }
      const entry = alarmKindOf(id)
      expect(alarmOf(notice)?.startsWith(circle[entry.severity])).toBe(true)
      expect(endedAlarmOf(notice) !== undefined).toBe(entry.ends)
    }
  })

  it('has a sender, a subject and a severity for every kind', () => {
    for (const kind of ALARM_KINDS) {
      expect(Object.values(ALARM_SENDER)).toContain(kind.sender)
      expect(kind.subject).not.toBe('')
      expect(Object.values(ALARM_SEVERITY)).toContain(kind.severity)
    }
  })
})

describe('the switches', () => {
  it('have every kind on at first but the medium and the low incidents, with no one who changed it, in the order of the list', async () => {
    const { switches } = switchesOver()

    const { switches: all } = await switches.list()

    expect(all.map(({ kind }) => kind)).toEqual(ALARM_KIND_IDS)
    expect(all.every(({ changedAt, changedBy }) => changedAt === null && changedBy === null)).toBe(true)
    expect(all.filter(({ enabled }) => !enabled).map(({ kind }) => kind)).toEqual(ALARM_KINDS_OFF_AT_FIRST)
    expect(await switches.off()).toEqual(ALARM_KINDS_OFF_AT_FIRST)
    expect(await switches.isOn('runner_down')).toBe(true)
    expect(await switches.isOn('incident_critical')).toBe(true)
    expect(await switches.isOn('incident_medium')).toBe(false)
  })

  it('switch a kind off and on again, and show who changed it last and when', async () => {
    const { switches } = switchesOver()

    const off = await switches.set('runner_down', false, ADMIN)

    expect(off).toEqual({
      kind: 'runner_down',
      enabled: false,
      changedAt: '2027-01-08T10:00:00.000Z',
      changedBy: 'ann@example.com'
    })
    expect(await switches.isOn('runner_down')).toBe(false)
    expect(await switches.isOn('user_cap_reached')).toBe(true)
    expect(await switches.off()).toEqual(['runner_down', ...ALARM_KINDS_OFF_AT_FIRST])
    expect((await switches.list()).switches.find(({ kind }) => kind === 'runner_down')?.changedBy).toBe(
      'ann@example.com'
    )

    await switches.set('runner_down', true, ADMIN)

    expect(await switches.off()).toEqual(ALARM_KINDS_OFF_AT_FIRST)
    expect((await switches.list()).switches.find(({ kind }) => kind === 'runner_down')?.enabled).toBe(true)
  })

  it('name the kinds that are off in the order of the list, whatever order they were switched in', async () => {
    const { switches } = switchesOver()
    await switches.set('service_key_spent', false, ADMIN)
    await switches.set('waitlist_joined', false, ADMIN)

    expect(await switches.off()).toEqual(['waitlist_joined', 'service_key_spent', ...ALARM_KINDS_OFF_AT_FIRST])
  })

  it('leave a kind on when they cannot be read, and say so in the log', async () => {
    const { switches, store, warned } = switchesOver()
    await switches.set('runner_down', false, ADMIN)
    store.broken = true

    expect(await switches.isOn('runner_down')).toBe(true)
    expect(warned).toHaveBeenCalledTimes(1)
  })
})

describe('the alarm chat of the API with a kind switched off', () => {
  const failing: Notice = { kind: NOTIFICATION_KIND.ServiceCheckFailed, params: { name: 'Groq key' } }

  function setUp(): {
    notifications: Notifications
    repository: MemoryNotifications
    store: MemorySwitches
    posted: string[]
    switches: AlarmSwitches
    failPost: { on: boolean }
  } {
    const repository = new MemoryNotifications()
    const posted: string[] = []
    const failPost = { on: false }
    let made = 0
    const { switches, store } = switchesOver()
    const notifications = new Notifications(
      repository,
      () => Promise.resolve([ADMIN]),
      everyoneWants,
      (_id, text) => {
        if (failPost.on) return Promise.reject(new Error('the queue is away'))
        posted.push(text)
        return Promise.resolve()
      },
      () => Promise.resolve(),
      noMail,
      () => Promise.resolve(),
      { now: () => new Date(Date.UTC(2027, 0, 8, 10, made++)) },
      () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
      quiet().log,
      undefined,
      undefined,
      switches
    )
    return { notifications, repository, store, posted, switches, failPost }
  }

  it('is told of everything while no kind was touched, and of the beginning, the reminder and the end of a kind that is on', async () => {
    const { notifications, posted } = setUp()

    await notifications.raise('check:a', failing)
    await notifications.raise('check:a', failing)
    await notifications.end('check:a', failing)

    expect(posted).toEqual([
      "🔴 🗝️ The service's Groq key failed its check.",
      "🟢 🗝️ The service's Groq key passes its check again."
    ])
  })

  it('keeps the beginning and the end of a kind that is off from the chat alone: the bell still has both', async () => {
    const { notifications, repository, switches, posted } = setUp()
    await switches.set('service_check_failed', false, ADMIN)

    await notifications.raise('check:a', failing)
    await notifications.end('check:a', failing)

    expect(posted).toEqual([])
    expect(repository.kept.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.ServiceCheckFailed,
      NOTIFICATION_KIND.AlarmEnded
    ])
    expect(repository.ongoing.size).toBe(0)
  })

  it('tells at the next look an alarm that goes on when its kind is switched on again, once, and not the bell again', async () => {
    const { notifications, repository, switches, posted } = setUp()
    await switches.set('service_check_failed', false, ADMIN)
    await notifications.raise('check:a', failing)
    await notifications.raise('check:a', failing)
    expect(posted).toEqual([])

    await switches.set('service_check_failed', true, ADMIN)
    await notifications.raise('check:a', failing)
    await notifications.raise('check:a', failing)

    expect(posted).toEqual(["🔴 🗝️ The service's Groq key failed its check."])
    expect(repository.kept).toHaveLength(1)
    // Its end is told as any end is
    await notifications.end('check:a', failing)
    expect(posted).toHaveLength(2)
  })

  it('says no end to a chat that never heard the beginning, though the kind is on again by then', async () => {
    const { notifications, switches, posted } = setUp()
    await switches.set('service_check_failed', false, ADMIN)
    await notifications.raise('check:a', failing)
    await switches.set('service_check_failed', true, ADMIN)

    await notifications.end('check:a', failing)

    expect(posted).toEqual([])
  })

  it('does not tell of an alarm that ended while its kind was off, after it was told while on', async () => {
    const { notifications, switches, posted } = setUp()
    await notifications.raise('check:a', failing)
    await switches.set('service_check_failed', false, ADMIN)

    await notifications.end('check:a', failing)

    expect(posted).toHaveLength(1)
  })

  it('tries again at the next look a held alarm that the chat could not be told', async () => {
    const { notifications, switches, posted, failPost } = setUp()
    await switches.set('service_check_failed', false, ADMIN)
    await notifications.raise('check:a', failing)
    await switches.set('service_check_failed', true, ADMIN)

    failPost.on = true
    await notifications.raise('check:a', failing)
    failPost.on = false
    await notifications.raise('check:a', failing)

    expect(posted).toEqual(["🔴 🗝️ The service's Groq key failed its check."])
  })

  it('holds the alarm before it tells the admins, so that a failure between the two never leaves it going on and unheard', async () => {
    const { notifications, repository, switches } = setUp()
    await switches.set('service_check_failed', false, ADMIN)
    const order: string[] = []
    const begin = repository.beginAlarm.bind(repository)
    repository.beginAlarm = (name) => {
      order.push(name)
      return begin(name)
    }
    const add = repository.add.bind(repository)
    repository.add = (items) => {
      order.push('bell')
      return add(items)
    }

    await notifications.raise('check:a', failing)

    expect(order).toEqual(['check:a', 'chat-held:check:a', 'bell'])
  })

  it('holds one alarm of a kind without holding another of the same kind', async () => {
    const { notifications, switches, posted } = setUp()
    await notifications.raise('check:a', failing)
    await switches.set('service_check_failed', false, ADMIN)
    await notifications.raise('check:b', failing)

    await switches.set('service_check_failed', true, ADMIN)
    await notifications.raise('check:a', failing)
    await notifications.raise('check:b', failing)

    expect(posted).toHaveLength(2)
  })

  it('does not tell of an event that comes once, while its kind is off, and tells it again when it is on', async () => {
    const { notifications, repository, switches, posted } = setUp()
    const waiting: Notice = { kind: NOTIFICATION_KIND.WaitlistJoined, key: 'waiting:1' }
    await switches.set('waitlist_joined', false, ADMIN)

    await notifications.tellAdmins(waiting)
    expect(posted).toEqual([])
    expect(repository.kept).toHaveLength(1)

    await switches.set('waitlist_joined', true, ADMIN)
    await notifications.tellAdmins({ ...waiting, key: 'waiting:2' })
    expect(posted).toEqual(['🔵 👤 A person joined the waiting list.'])
  })

  it('leaves the other kinds on while one is off', async () => {
    const { notifications, switches, posted } = setUp()
    await switches.set('runner_down', false, ADMIN)

    await notifications.raise('runner:a', { kind: NOTIFICATION_KIND.RunnerDown, params: { group: 'main' } })
    await notifications.raise('check:a', failing)

    expect(posted).toEqual(["🔴 🗝️ The service's Groq key failed its check."])
  })

  it('sends when the switches cannot be read', async () => {
    const { notifications, store, posted } = setUp()
    store.rows.set('service_check_failed', {
      kind: 'service_check_failed',
      enabled: false,
      changedAt: new Date(),
      changedBy: null
    })
    store.broken = true

    await notifications.raise('check:a', failing)

    expect(posted).toHaveLength(1)
  })
})
