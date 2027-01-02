import { jest } from '@jest/globals'
import {
  INCIDENT_SOURCE,
  type IncidentSignal,
  OWN_FAULT,
  RUN_TRIGGER,
  STAGE,
  type IncidentReporter
} from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { Runs, stageFailureOf } from '../../src/runs/index.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryRuns, RecordingQueue } from '../support/memory-runs.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active' as const,
  googleOff: false,
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
let now = new Date('2027-01-10T10:00:00Z')
const clock = { now: () => now }
let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

async function setUp(): Promise<{ runs: Runs; repository: MemoryRuns; reported: IncidentSignal[] }> {
  const queue = new RecordingQueue()
  const bots = new Bots(new MemoryBots(), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
  await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
  const repository = new MemoryRuns()
  const reported: IncidentSignal[] = []
  const incidents: IncidentReporter = { report: (signal) => reported.push(signal) }
  const runs = new Runs(
    repository,
    bots,
    queue,
    clock,
    newId,
    { pauseAfterFailures: 3 },
    largeLimits(),
    new RecordingNotifier(),
    incidents
  )
  return { runs, repository, reported }
}

/** A scheduled run of the bot, at its search. */
async function searching(runs: Runs, repository: MemoryRuns): Promise<string> {
  await runs.startScheduled(BOT_ID)
  const id = [...repository.runs.keys()].at(-1) ?? ''
  await runs.begin(id, STAGE.Search)
  return id
}

describe('the incidents of the runs and their stages (task 18.3)', () => {
  it('tells of a failed stage by the class of its error, with the user and the bot, and never the reason', async () => {
    const { runs, repository, reported } = await setUp()
    const id = await searching(runs, repository)

    await runs.fail(id, STAGE.Search, 'what a user wrote', undefined, stageFailureOf(new TypeError('x is undefined')))

    expect(reported).toEqual([
      { source: INCIDENT_SOURCE.Stage, kind: 'TypeError', place: 'search', userId: ANN.id, botId: BOT_ID, at: now }
    ])
  })

  it('marks the failure that pauses its bot as told by the chat’s own kind, and no other', async () => {
    const { runs, repository, reported } = await setUp()

    for (let run = 0; run < 3; run++) {
      const id = await searching(runs, repository)
      await runs.fail(id, STAGE.Search, 'it failed', undefined, stageFailureOf(new TypeError('x')))
    }

    expect(reported.map((signal) => signal.alarmed)).toEqual([undefined, undefined, true])
  })

  it('tells of a run that broke off by its own kind', async () => {
    const { runs, repository, reported } = await setUp()
    const id = await searching(runs, repository)

    await runs.fail(id, STAGE.Search, 'broke off', undefined, {
      source: INCIDENT_SOURCE.Run,
      kind: 'stopped_without_ending'
    })

    expect(reported).toMatchObject([{ source: INCIDENT_SOURCE.Run, kind: 'stopped_without_ending', place: 'search' }])
  })

  it('names a failure whose caller named no cause as a failed stage', async () => {
    const { runs, repository, reported } = await setUp()
    const id = await searching(runs, repository)

    await runs.fail(id, STAGE.Search, 'no sources')

    expect(reported).toMatchObject([{ source: INCIDENT_SOURCE.Stage, kind: 'StageFailed' }])
  })

  it.each(Object.values(OWN_FAULT))(
    'tells of nothing that the user’s own setup caused (%s), and fails the run',
    async (fault) => {
      const { runs, repository, reported } = await setUp()
      const id = await searching(runs, repository)

      await runs.fail(id, STAGE.Search, 'refused', undefined, stageFailureOf(new Error('refused'), fault))

      expect(reported).toEqual([])
      expect(repository.runs.get(id)?.state).toBe('failed')
    }
  )

  it('tells of nothing for a run that was not failed by this call', async () => {
    const { runs, reported } = await setUp()

    await runs.fail(
      '00000000-0000-4000-8000-000000000999',
      STAGE.Search,
      'gone',
      undefined,
      stageFailureOf(new TypeError())
    )

    expect(reported).toEqual([])
  })
})

describe('the watch of what a bot’s scheduled runs find (task 18.3)', () => {
  /** A scheduled run whose search found `found` candidates; the clock goes on an hour after it. */
  async function searched(runs: Runs, repository: MemoryRuns, found: number): Promise<void> {
    const id = await searching(runs, repository)
    await runs.recordCandidates(
      id,
      Array.from({ length: found }, (_, index) => ({
        link: `https://example.com/${String(index)}`,
        title: 'a title',
        foundBy: ['tavily'],
        publishedAt: now,
        topic: 'news'
      })) as never
    )
    await runs.complete(id, STAGE.Search)
    now = new Date(now.getTime() + 60 * 60 * 1000)
  }

  it('tells of three runs in a row that found nothing, as an incident of the bot', async () => {
    const { runs, repository, reported } = await setUp()
    for (let run = 0; run < 3; run += 1) await searched(runs, repository, 0)

    await runs.watchFound({ botId: BOT_ID, userId: ANN.id, trigger: RUN_TRIGGER.Scheduled })

    expect(reported).toEqual([
      {
        source: INCIDENT_SOURCE.EmptyRuns,
        kind: 'nothing_found',
        place: 'search',
        userId: ANN.id,
        botId: BOT_ID,
        at: now
      }
    ])
  })

  it('tells of items below 30% of the week’s average', async () => {
    const { runs, repository, reported } = await setUp()
    for (const found of [10, 10, 10, 2]) await searched(runs, repository, found)

    await runs.watchFound({ botId: BOT_ID, userId: ANN.id, trigger: RUN_TRIGGER.Scheduled })

    expect(reported).toMatchObject([{ source: INCIDENT_SOURCE.ItemsDrop, kind: 'items_below_average' }])
  })

  it('watches no run but a scheduled one, and asks the store nothing for it', async () => {
    const { runs, repository, reported } = await setUp()
    const asked = jest.spyOn(repository, 'foundOfScheduledRuns')

    await runs.watchFound({ botId: BOT_ID, userId: ANN.id, trigger: RUN_TRIGGER.Manual })

    expect(asked).not.toHaveBeenCalled()
    expect(reported).toEqual([])
  })
})
