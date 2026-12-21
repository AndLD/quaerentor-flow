import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatMigrationReport,
  LegacyConfigurationInvalid,
  LegacyExportInvalid,
  parseMigrationCommand,
  readLegacyExport,
  UsageError
} from '../../../src/migration/index.js'
import { parseEnvironmentFile } from '../../../src/migration/infrastructure/legacy-export-reader.js'
import { legacyConfiguration } from '../../../src/migration/application/legacy-configuration.js'
import { stableId } from '../../../src/migration/domain/stable-id.js'

const FIXTURE = fileURLToPath(new URL('../../fixtures/legacy-export', import.meta.url))
const OWNER = '00000000-0000-4000-8000-0000000000aa'

/** A copy of the fixture that a test may break. */
function copyOfFixture(): { directory: string; done: () => void } {
  const directory = mkdtempSync(join(tmpdir(), 'legacy-'))
  cpSync(FIXTURE, directory, { recursive: true })
  return {
    directory,
    done: () => {
      rmSync(directory, { recursive: true, force: true })
    }
  }
}

describe('the ids of the move', () => {
  it('are the same for the same record of the same owner, and differ by owner, kind and record', () => {
    const id = stableId(OWNER, 'run', 'abc')

    expect(id).toBe(stableId(OWNER, 'run', 'abc'))
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(
      new Set([id, stableId(OWNER, 'run', 'abd'), stableId(OWNER, 'news-item', 'abc'), stableId('other', 'run', 'abc')])
        .size
    ).toBe(4)
  })
})

describe('the command line of the move', () => {
  it('is a dry run unless it says --apply, and takes the environment file from the export by default', () => {
    expect(parseMigrationCommand(['--from', '/export', '--owner', OWNER])).toEqual({
      from: '/export',
      environmentFile: '/export/news-bot.env',
      owner: OWNER,
      botName: 'News digest',
      apply: false
    })
    expect(
      parseMigrationCommand(['--from', '/e', '--owner', OWNER, '--env', '/x.env', '--name', 'Mine', '--apply'])
    ).toMatchObject({ environmentFile: '/x.env', botName: 'Mine', apply: true })
  })

  it.each([
    [['--owner', OWNER], '--from is needed'],
    [['--from', '/e'], '--owner is needed'],
    [['--from', '/e', '--owner', 'not-a-uuid'], '--owner is needed'],
    [['--from', '/e', '--owner'], '--owner needs a value'],
    [['--from', '/e', '--owner', OWNER, '--force'], 'Unknown argument --force']
  ])('refuses %j', (args, message) => {
    expect(() => parseMigrationCommand(args)).toThrow(UsageError)
    expect(() => parseMigrationCommand(args)).toThrow(message)
  })
})

describe('the report', () => {
  const tables = [{ table: 'bots' as const, planned: 1, present: 0, missing: 1, written: 0 }]

  it('says that a dry run wrote nothing, and lists what was left and what is not exact', () => {
    const text = formatMigrationReport({ applied: false, tables, left: ['outlets'], notes: ['no text'] })

    expect(text).toContain('dry run: nothing was written')
    expect(text).toContain('to write')
    expect(text).toContain('Left for later:\n  - outlets')
    expect(text).toContain('Not exact:\n  - no text')
  })

  it('names an applied move, and leaves out empty lists', () => {
    const text = formatMigrationReport({ applied: true, tables, left: [], notes: [] })

    expect(text).toContain('(applied)')
    expect(text).not.toContain('Left for later')
    expect(text).not.toContain('Not exact')
  })
})

describe('the environment file of 0.1.0', () => {
  it('is KEY=value lines, with comments and blank lines left out', () => {
    expect(parseEnvironmentFile('# a\n\nA=1\n B = two=2 \nbad\n=x\n')).toEqual({ A: '1', B: 'two=2' })
  })
})

describe('the export of 0.1.0', () => {
  const environment = join(FIXTURE, 'news-bot.env')

  it('is read with its dates, numbers and settings', () => {
    const data = readLegacyExport(FIXTURE, environment)

    expect(data.runs.map((run) => run.id.slice(0, 2))).toEqual(['11', '22', '33', '44'])
    expect(data.runs[3]?.startedAt.toISOString()).toBe('2026-12-02T08:00:00.000Z')
    expect(data.newsItems[1]?.importance).toBe(0.5)
    expect(data.settings).toEqual({
      schedulePaused: false,
      scheduleTimes: ['08:00', '17:00'],
      sourceSwitches: { 'google-news': true, rss: false }
    })
    expect(data.untransferred).toEqual({ candidates: 1 })
    expect(data.outlets.map(({ domain }) => domain)).toContain('off.example')
    expect(data.feedStates[0]?.failedAt?.toISOString()).toBe('2026-12-02T07:00:00.000Z')
  })

  it('names the file and the line of a document that is not JSON or not a run', () => {
    const { directory, done } = copyOfFixture()
    try {
      writeFileSync(join(directory, 'store', 'search_runs.jsonl'), '{"id": "x"\n')
      expect(() => readLegacyExport(directory, join(directory, 'news-bot.env'))).toThrow(
        /search_runs.jsonl, line 1: it is not JSON/
      )
      writeFileSync(join(directory, 'store', 'search_runs.jsonl'), '{"id":"x"}\n')
      expect(() => readLegacyExport(directory, join(directory, 'news-bot.env'))).toThrow(
        /search_runs.jsonl, line 1: startedAt/
      )
    } finally {
      done()
    }
  })

  it('names a file that is missing', () => {
    const { directory, done } = copyOfFixture()
    try {
      rmSync(join(directory, 'store', 'outlets.jsonl'))
      expect(() => readLegacyExport(directory, join(directory, 'news-bot.env'))).toThrow(LegacyExportInvalid)
      expect(() => readLegacyExport(directory, join(directory, 'none.env'))).toThrow(/environment file cannot be read/)
      rmSync(join(directory, 'config', 'topics.json'))
      expect(() => readLegacyExport(directory, join(directory, 'news-bot.env'))).toThrow(
        /topics.json: it cannot be read as JSON/
      )
    } finally {
      done()
    }
  })
})

describe('the configuration of the bot', () => {
  const data = readLegacyExport(FIXTURE, join(FIXTURE, 'news-bot.env'))
  const noSwitches = { schedulePaused: false, sourceSwitches: {} }

  it('takes the values of the environment where the admin bot set none', () => {
    const configuration = legacyConfiguration({
      ...data,
      settings: noSwitches,
      environment: {
        ...data.environment,
        SEARCH_SCHEDULE: '06:00, 18:00',
        LOOK_BACK_HOURS: '12',
        TELEGRAM_CHANNELS: '@a_channel,@b_channel'
      }
    })

    expect(configuration.schedule.times).toEqual(['06:00', '18:00'])
    expect(configuration.lookBackHours).toBe(12)
    expect(configuration.destinations.map(({ id, channel }) => [id, channel])).toEqual([
      ['main', '@a_channel'],
      ['channel-2', '@b_channel']
    ])
  })

  it('uses the defaults of 0.1.0 where the environment says nothing', () => {
    const environment = { TELEGRAM_CHANNELS: '@owner_channel' }

    const configuration = legacyConfiguration({ ...data, settings: noSwitches, environment })

    expect(configuration).toMatchObject({
      schedule: { times: ['07:00', '16:00'] },
      lookBackHours: 24,
      itemLimit: 30,
      retention: { enabled: false, days: 3 }
    })
  })

  it.each([
    ['333', 300],
    ['300', 300],
    ['101', 101]
  ])('gives the bot no more items than the service allows: NEWS_LIMIT %s becomes %i', (limit, taken) => {
    const environment = { ...data.environment, NEWS_LIMIT: limit }

    expect(legacyConfiguration({ ...data, environment }).itemLimit).toBe(taken)
  })

  it('refuses an environment with no channel', () => {
    expect(() => legacyConfiguration({ ...data, environment: {} })).toThrow(/names no channel/)
  })

  it('names the field of a file that the configuration does not accept', () => {
    const wrongFiles = { ...data, files: { ...data.files, sources: { sources: 'none' } } }
    expect(() => legacyConfiguration(wrongFiles)).toThrow(LegacyConfigurationInvalid)
    expect(() => legacyConfiguration(wrongFiles)).toThrow(/sources/)

    const wrongChannel = { ...data, environment: { ...data.environment, TELEGRAM_CHANNELS: '@ab' } }
    expect(() => legacyConfiguration(wrongChannel)).toThrow(/destinations\.0\.channel/)
  })
})
