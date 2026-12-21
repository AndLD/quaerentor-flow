import { HttpException } from '@nestjs/common'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { User } from '../../src/accounts/index.js'
import { createDatabase } from '../../src/database/index.js'
import { RUN_FAILURE, type Runs, type StoredRun, type TestUsage } from '../../src/runs/index.js'
import { TEST_FAILURE, TEST_MODE, TestMode, TestModeModule, inRefusedRegion } from '../../src/test-mode/index.js'
import type { TestModeRepository } from '../../src/test-mode/application/test-mode-repository.js'
import { TestModeController } from '../../src/test-mode/interfaces/test-mode.controller.js'
import { MemoryRuns } from '../support/memory-runs.js'

const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }
const user = { id: 'ann', timeZone: 'Europe/Kyiv' } as User
const run = {
  id: 'r',
  botId: 'b',
  userId: 'ann',
  botVersion: 1,
  runnerGroup: 'default',
  trigger: 'test',
  state: 'queued',
  stages: {},
  createdAt: at,
  updatedAt: at
} as unknown as StoredRun

interface Fakes {
  outside: boolean | null
  room: boolean
  usage: TestUsage
  started: Awaited<ReturnType<Runs['test']>>
}

const setUp = (fakes: Partial<Fakes> = {}): { mode: TestMode; saved: boolean[] } => {
  const { outside = true, room = true, usage = { used: 1, today: 1 }, started = succeeded(run) } = fakes
  const saved: boolean[] = []
  let residence = outside
  const repository: TestModeRepository = {
    residenceOf: () => Promise.resolve(residence),
    saveResidence: (_userId, value) => {
      saved.push(value)
      residence = value
      return Promise.resolve()
    },
    isWaiting: () => Promise.resolve(false)
  }
  const mode = new TestMode(
    repository,
    {
      test: () => Promise.resolve(started),
      testUsage: () => Promise.resolve(usage),
      testLimits: { perUser: 5, perUserADay: 3, serviceADay: 40 }
    },
    { hasRoom: () => Promise.resolve(room) },
    clock
  )
  return { mode, saved }
}

describe('the countries where no test run is made', () => {
  it('are told by the time zones of the European Economic Area, Switzerland and the United Kingdom', () => {
    for (const zone of ['Europe/Berlin', 'Europe/London', 'Europe/Zurich', 'Atlantic/Reykjavik', 'Asia/Nicosia']) {
      expect([zone, inRefusedRegion(zone)]).toEqual([zone, true])
    }
    for (const zone of ['Europe/Kyiv', 'Europe/Istanbul', 'America/New_York', 'Asia/Tokyo', '']) {
      expect([zone, inRefusedRegion(zone)]).toEqual([zone, false])
    }
  })
})

describe('the test mode', () => {
  it('tells what is left, when the limits open again and whether the service has room', async () => {
    const opens = new Date('2026-12-13T09:00:00Z')

    expect(await setUp({ outside: null }).mode.status(user)).toEqual({
      residence: 'unanswered',
      regionRefused: false,
      ready: true,
      left: 4,
      leftToday: 2,
      waiting: false
    })
    const spent = setUp({
      outside: false,
      room: false,
      usage: { used: 9, today: 3, userOpensAt: opens, serviceOpensAt: opens }
    })
    expect(await spent.mode.status({ ...user, timeZone: 'Europe/Paris' })).toEqual({
      residence: 'inside',
      regionRefused: true,
      ready: false,
      left: 0,
      leftToday: 0,
      opensAt: opens.toISOString(),
      serviceOpensAt: opens.toISOString(),
      waiting: false
    })
  })

  it('starts a run for a user who lives outside, with a key with room, and refuses the others', async () => {
    const reason = async (fakes: Partial<Fakes>, zone = 'Europe/Kyiv', account = user): Promise<unknown> => {
      const result = await setUp(fakes).mode.start(account, 'b', zone)
      return result.ok ? result.value.id : result.error.failure
    }

    expect(await reason({})).toBe('r')
    expect(await reason({ outside: null })).toBe(TEST_FAILURE.ResidenceNeeded)
    expect(await reason({ outside: false })).toBe(TEST_FAILURE.Region)
    expect(await reason({}, 'Europe/Berlin')).toBe(TEST_FAILURE.Region)
    expect(await reason({}, 'Europe/Kyiv', { ...user, timeZone: 'Europe/London' })).toBe(TEST_FAILURE.Region)
    expect(await reason({ room: false })).toBe(TEST_FAILURE.NoKeyRoom)
    expect(await reason({ started: failed({ failure: RUN_FAILURE.TestRunsUsed }) })).toBe(RUN_FAILURE.TestRunsUsed)
  })
})

describe('the routes of the test mode', () => {
  const statusOf = async (failure: string): Promise<[number, unknown]> => {
    const controller = new TestModeController({
      start: (): Promise<Result<StoredRun, never>> => Promise.resolve(failed({ failure }) as never)
    } as unknown as TestMode)
    try {
      await controller.start(user, 'b', { timeZone: 'Europe/Kyiv' })
      return [200, undefined]
    } catch (error) {
      const http = error as HttpException
      return [http.getStatus(), (http.getResponse() as { code?: string }).code]
    }
  }

  it('answers each refusal with its status and code', async () => {
    expect(await statusOf(TEST_FAILURE.ResidenceNeeded)).toEqual([403, 'test_residence_needed'])
    expect(await statusOf(TEST_FAILURE.Region)).toEqual([403, 'test_region'])
    expect(await statusOf(TEST_FAILURE.NoKeyRoom)).toEqual([503, 'test_busy'])
    expect(await statusOf(RUN_FAILURE.TestServiceFull)).toEqual([503, 'test_busy'])
    expect(await statusOf(RUN_FAILURE.TestRunsUsed)).toEqual([429, 'test_runs_used'])
    expect(await statusOf(RUN_FAILURE.TestRunsToday)).toEqual([429, 'test_runs_today'])
    expect(await statusOf(RUN_FAILURE.Running)).toEqual([409, 'run_in_progress'])
    expect(await statusOf(RUN_FAILURE.Blocked)).toEqual([409, 'bot_owner_blocked'])
    expect(await statusOf(RUN_FAILURE.Deleting)).toEqual([409, 'bot_owner_deleting'])
    expect((await statusOf(RUN_FAILURE.NotFound))[0]).toBe(404)
  })

  it('reads and keeps the answer of where the user lives', async () => {
    const { mode, saved } = setUp({ outside: null })
    const controller = new TestModeController(mode)

    expect((await controller.status(user)).residence).toBe('unanswered')
    expect((await controller.answer(user, { outside: true })).residence).toBe('outside')
    expect(saved).toEqual([true])
  })

  it('answers a started run as the runs do', async () => {
    const { mode } = setUp({ started: succeeded({ ...run, id: 'started' }) })

    expect(await new TestModeController(mode).start(user, 'b', { timeZone: 'Europe/Kyiv' })).toMatchObject({
      id: 'started',
      trigger: 'test'
    })
  })

  it('is made from the services of the process', () => {
    const providers = Reflect.getMetadata('providers', TestModeModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const factory = providers.find(({ provide }) => provide === TEST_MODE)?.useFactory as (
      ...args: unknown[]
    ) => unknown
    const runs = new MemoryRuns()

    expect(factory(createDatabase('postgresql://nobody@localhost:9/none'), runs, clock)).toBeInstanceOf(TestMode)
  })
})
