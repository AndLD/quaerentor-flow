import { jest } from '@jest/globals'
import { MAINTENANCE_STATUS } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND, type NoticeParams, type NotificationKind } from '@quaerentor/kernel'
import type { MaintenanceRepository } from '../../src/site/application/maintenance-repository.js'
import { MAINTENANCE_REFUSAL, MaintenanceMode } from '../../src/site/application/maintenance-mode.js'
import type { Maintenance } from '../../src/site/domain/maintenance.js'

const NOW = new Date('2026-12-24T10:00:00Z')
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const at = (offsetMs: number): string => new Date(NOW.getTime() + offsetMs).toISOString()

class MemoryRepository implements MaintenanceRepository {
  row: Maintenance | null = null
  failing = false
  read(): Promise<Maintenance | null> {
    return this.failing ? Promise.reject(new Error('the store is down')) : Promise.resolve(this.row)
  }
  save(maintenance: Maintenance): Promise<void> {
    this.row = maintenance
    return Promise.resolve()
  }
  markStartTold(setAt: Date): Promise<void> {
    if (this.row?.setAt.getTime() === setAt.getTime()) this.row = { ...this.row, startTold: true }
    return Promise.resolve()
  }
  clear(setAt: Date): Promise<boolean> {
    const same = this.row?.setAt.getTime() === setAt.getTime()
    if (same) this.row = null
    return Promise.resolve(same)
  }
}

interface Told {
  kind: NotificationKind
  params: NoticeParams
  key: string
  email?: boolean | undefined
}

function setUp(): {
  mode: MaintenanceMode
  repository: MemoryRepository
  told: Told[]
  clock: { now: () => Date }
  tellFails: { value: boolean }
  logged: jest.Mock<Logger['error']>
} {
  const repository = new MemoryRepository()
  const told: Told[] = []
  const tellFails = { value: false }
  const clock = { now: () => NOW }
  const logged = jest.fn<Logger['error']>()
  const logger: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: logged }
  const notices = {
    tellAll: (kind: NotificationKind, params: NoticeParams, key: string, email?: boolean): Promise<number> => {
      if (tellFails.value) return Promise.reject(new Error('the queue is down'))
      told.push({ kind, params, key, email })
      return Promise.resolve(3)
    }
  }
  return { mode: new MaintenanceMode(repository, notices, clock, logger), repository, told, clock, tellFails, logged }
}

describe('the maintenance mode', () => {
  it('is off until an admin starts it', async () => {
    const { mode } = setUp()
    expect(await mode.state()).toEqual({ status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null })
    expect(await mode.isActive()).toBe(false)
  })

  it('starts at once with no time, tells the users that it started, and shows no end', async () => {
    const { mode, told } = setUp()

    expect(await mode.start({})).toEqual({
      status: MAINTENANCE_STATUS.Active,
      startsAt: NOW.toISOString(),
      expectedEnd: null
    })

    expect(await mode.isActive()).toBe(true)
    expect(told.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.MaintenanceStarted])
    expect(told[0]?.params).toEqual({ startsAt: NOW.toISOString() })
  })

  it('starts at once with the expected end told to the users', async () => {
    const { mode, told } = setUp()

    const state = await mode.start({ startsAt: null, expectedEnd: at(2 * HOUR) })

    expect(state).toMatchObject({ status: MAINTENANCE_STATUS.Active, expectedEnd: at(2 * HOUR) })
    expect(told[0]?.params).toEqual({ startsAt: NOW.toISOString(), expectedEnd: at(2 * HOUR) })
  })

  it('takes a start within a minute of now, behind or ahead, as a start at once', async () => {
    const { mode } = setUp()
    expect(await mode.start({ startsAt: at(-30_000) })).toMatchObject({ status: MAINTENANCE_STATUS.Active })
  })

  it('announces a start to come: the website goes on, the users are told, and the start is told when its time comes', async () => {
    const { mode, repository, told, clock } = setUp()

    expect(await mode.start({ startsAt: at(3 * HOUR), expectedEnd: at(5 * HOUR) })).toEqual({
      status: MAINTENANCE_STATUS.Scheduled,
      startsAt: at(3 * HOUR),
      expectedEnd: at(5 * HOUR)
    })
    expect(await mode.isActive()).toBe(false)
    expect(told.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.MaintenanceAnnounced])

    await mode.settle()
    expect(told).toHaveLength(1)

    clock.now = () => new Date(NOW.getTime() + 3 * HOUR)
    expect(await mode.isActive()).toBe(true)
    await mode.settle()
    await mode.settle()
    expect(told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.MaintenanceAnnounced,
      NOTIFICATION_KIND.MaintenanceStarted
    ])
    expect(repository.row?.startTold).toBe(true)
  })

  it('tells the start again at the next look when the users could not be told, and says so in the log', async () => {
    const { mode, repository, told, tellFails, logged } = setUp()
    tellFails.value = true

    expect(await mode.start({})).toMatchObject({ status: MAINTENANCE_STATUS.Active })
    expect(repository.row?.startTold).toBe(false)
    expect(logged).toHaveBeenCalledTimes(1)

    tellFails.value = false
    await mode.settle()
    expect(told.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.MaintenanceStarted])
    expect(repository.row?.startTold).toBe(true)
  })

  it('keeps what was saved when the announcement cannot be told', async () => {
    const { mode, tellFails } = setUp()
    tellFails.value = true
    expect(await mode.start({ startsAt: at(HOUR) })).toMatchObject({ status: MAINTENANCE_STATUS.Scheduled })
  })

  it.each([
    ['a start in the past', { startsAt: at(-HOUR) }],
    ['a start more than 60 days ahead', { startsAt: at(61 * 24 * HOUR) }],
    ['an end before the start', { startsAt: at(2 * HOUR), expectedEnd: at(HOUR) }],
    ['an end at the start', { startsAt: at(2 * HOUR), expectedEnd: at(2 * HOUR) }],
    ['an end in the past for a start at once', { expectedEnd: at(-HOUR) }]
  ])('refuses %s and keeps nothing', async (_name, body) => {
    const { mode, repository, told } = setUp()
    expect(await mode.start(body)).toBe(MAINTENANCE_REFUSAL.Time)
    expect(repository.row).toBeNull()
    expect(told).toEqual([])
  })

  it('refuses a second maintenance while one is announced or on', async () => {
    const { mode } = setUp()
    await mode.start({ startsAt: at(HOUR) })
    expect(await mode.start({})).toBe(MAINTENANCE_REFUSAL.Exists)
  })

  it('cancels an announced maintenance and tells the users', async () => {
    const { mode, told } = setUp()
    await mode.start({ startsAt: at(HOUR) })

    expect(await mode.end()).toEqual({ status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null })

    expect(told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.MaintenanceAnnounced,
      NOTIFICATION_KIND.MaintenanceCancelled
    ])
    expect(await mode.start({})).toMatchObject({ status: MAINTENANCE_STATUS.Active })
  })

  it('ends a maintenance that is on and tells the users, each stage under a key of its own that is the same each time', async () => {
    const { mode, told } = setUp()
    await mode.start({})

    await mode.end()

    expect(told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.MaintenanceStarted,
      NOTIFICATION_KIND.MaintenanceEnded
    ])
    expect(new Set(told.map(({ key }) => key)).size).toBe(2)
    expect(await mode.isActive()).toBe(false)
  })

  it('tells a maintenance that was on before its start was told as cancelled: it never began for the users', async () => {
    const { mode, tellFails, told } = setUp()
    tellFails.value = true
    await mode.start({})
    tellFails.value = false

    await mode.end()

    expect(told.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.MaintenanceCancelled])
  })

  it('refuses to end a maintenance that is not there', async () => {
    const { mode, told } = setUp()
    expect(await mode.end()).toBe(MAINTENANCE_REFUSAL.None)
    expect(told).toEqual([])
  })

  it('is no maintenance when the store cannot be read, and says so in the log: a failing store does not shut the website', async () => {
    const { mode, repository, logged } = setUp()
    repository.failing = true
    expect(await mode.isActive()).toBe(false)
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('keeps the box "Also by email" of the form for every stage of the maintenance: the announcement, the start and the end', async () => {
    const { mode, told, clock } = setUp()

    await mode.start({ startsAt: at(3 * HOUR), alsoByEmail: true })
    clock.now = () => new Date(NOW.getTime() + 3 * HOUR)
    await mode.settle()
    await mode.end()

    expect(told.map(({ kind, email }) => [kind, email])).toEqual([
      [NOTIFICATION_KIND.MaintenanceAnnounced, true],
      [NOTIFICATION_KIND.MaintenanceStarted, true],
      [NOTIFICATION_KIND.MaintenanceEnded, true]
    ])
  })

  it('sends no email of a maintenance whose box was cleared, and leaves the choice to the switch when the form had none', async () => {
    const cleared = setUp()
    await cleared.mode.start({ startsAt: at(3 * HOUR), alsoByEmail: false })
    await cleared.mode.end()
    expect(cleared.told.map(({ email }) => email)).toEqual([false, false])

    const unset = setUp()
    await unset.mode.start({ startsAt: at(3 * HOUR) })
    await unset.mode.end()
    expect(unset.told.map(({ email }) => email)).toEqual([undefined, undefined])
    expect(unset.repository.row).toBeNull()
  })
})
