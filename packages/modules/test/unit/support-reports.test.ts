import { REPORT_AUTHOR, REPORT_KIND, REPORT_RULES, REPORT_STATUS } from '@quaerentor/contracts'
import { type Notice, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { FileStorageUnavailable } from '../../src/accounts/application/file-storage.js'
import { ImageRefused } from '../../src/accounts/index.js'
import { REPORT_FAILURE, Reports } from '../../src/support/application/reports.js'
import {
  type NewReport,
  type NewReportMessage,
  REPORT_WRITE,
  type ReportStore,
  type ReportWrite,
  type StoredReport
} from '../../src/support/application/report-store.js'
import { reopenableSince, reopenableUntil } from '../../src/support/domain/report-reopening.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'

const at = new Date('2027-01-02T10:00:00Z')
const DAY_MS = 86_400_000
const USER = '00000000-0000-4000-8000-00000000000a'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const PICTURE = JPEG.toString('base64')
const context = { page: '/app/bots/x', browser: 'Firefox on Linux', botId: null, runId: null }

/** A store that writes what it is told to, so that the use cases are seen alone: what they keep, delete and refuse before and after it. */
class StubStore implements ReportStore {
  write: ReportWrite = REPORT_WRITE.Done
  failing = false
  written: NewReport[] = []
  messages: NewReportMessage[] = []
  found: StoredReport | null = null
  owner: string | null = null

  countSince(): Promise<number> {
    return Promise.resolve(3)
  }

  contextOf(): Promise<{ botId: null; runId: null }> {
    return Promise.resolve({ botId: null, runId: null })
  }

  create(report: NewReport): Promise<ReportWrite> {
    if (this.failing) return Promise.reject(new Error('the database is down'))
    this.written.push(report)
    this.found = stored(report.id, [report.message.text])
    return Promise.resolve(this.write)
  }

  addMessage(_userId: string, _reportId: string, message: NewReportMessage): Promise<ReportWrite> {
    if (this.failing) return Promise.reject(new Error('the database is down'))
    this.messages.push(message)
    return Promise.resolve(this.write)
  }

  list(): Promise<never[]> {
    return Promise.resolve([])
  }

  find(): Promise<StoredReport | null> {
    return Promise.resolve(this.found)
  }

  pictureOwnerOf(): Promise<string | null> {
    return Promise.resolve(this.owner)
  }
}

const stored = (id: string, texts: string[]): StoredReport => ({
  id,
  kind: REPORT_KIND.Problem,
  status: REPORT_STATUS.New,
  page: '/app',
  browser: 'Firefox',
  botId: null,
  runId: null,
  createdAt: at,
  updatedAt: at,
  closedAt: null,
  messages: texts.map((text, number) => ({
    id: `00000000-0000-4000-8000-00000000010${String(number)}`,
    author: REPORT_AUTHOR.User,
    text,
    createdAt: at,
    pictures: []
  }))
})

function reportsOf(): {
  reports: Reports
  store: StubStore
  files: MemoryFiles
  warnings: string[]
  told: Notice[]
} {
  const store = new StubStore()
  const files = new MemoryFiles()
  const warnings: string[] = []
  const told: Notice[] = []
  let next = 0
  const reports = new Reports(
    store,
    files,
    { now: () => at },
    { warn: (message) => void warnings.push(message) },
    { tellAdmins: (notice) => Promise.resolve(void told.push(notice)) },
    () => `00000000-0000-4000-8000-0000000002${String(next++).padStart(2, '0')}`
  )
  return { reports, store, files, warnings, told }
}

describe('the reports of a user (task 18.2)', () => {
  it('says how many new reports are left of the ten a day, and whether pictures are kept', async () => {
    const { reports } = reportsOf()
    expect(await reports.allowance(USER)).toEqual({ left: REPORT_RULES.reportsPerDay - 3, limit: 10, pictures: true })
  })

  it('refuses a text that looks like a key before it keeps a picture or writes a row, and says nothing of the text', async () => {
    const { reports, store, files, warnings } = reportsOf()
    const text = 'my key is sk-abcdefghijklmnopqrstuvwxyz0123456789'

    const result = await reports.create(USER, { kind: REPORT_KIND.Problem, text, pictures: [PICTURE], context })
    expect(result).toEqual({ ok: false, error: REPORT_FAILURE.Secret })
    expect(await reports.reply(USER, store.found?.id ?? 'x', { text, pictures: [PICTURE] })).toEqual({
      ok: false,
      error: REPORT_FAILURE.Secret
    })

    expect(store.written).toEqual([])
    expect(files.calls).toEqual([])
    expect(JSON.stringify(warnings)).not.toContain('sk-')
  })

  it('refuses a key in the page or the browser of the context too, whatever route brought it', async () => {
    const { reports, store } = reportsOf()

    const result = await reports.create(USER, {
      kind: REPORT_KIND.Problem,
      text: 'It fails',
      pictures: [],
      context: { ...context, page: '/app/AIzaSyA1234567890abcdefghijklmnopqrstuv' }
    })

    expect(result).toEqual({ ok: false, error: REPORT_FAILURE.Secret })
    expect(store.written).toEqual([])
  })

  it('keeps each picture under a key of its own, in its place, and writes the report with them', async () => {
    const { reports, store, files } = reportsOf()

    const result = await reports.create(USER, {
      kind: REPORT_KIND.Idea,
      text: 'A wish',
      pictures: [PICTURE, PICTURE],
      context
    })

    expect(result.ok).toBe(true)
    const [written] = store.written
    expect(written?.message.pictures.map(({ position }) => position)).toEqual([0, 1])
    const keys = written?.message.pictures.map(({ key }) => key) ?? []
    expect(new Set(keys).size).toBe(2)
    for (const key of keys) {
      expect(key).toMatch(/^support\/[0-9a-f-]{36}\.jpg$/)
      expect(files.files.get(key)?.contentType).toBe('image/jpeg')
    }
  })

  it('tells the admins of a new report by its id and its kind, with no name and no word of the text, and of no report that was refused', async () => {
    const { reports, store, told } = reportsOf()
    const text = 'Maria Ivanova cannot pay: maria@example.com'

    const result = await reports.create(USER, { kind: REPORT_KIND.Payment, text, pictures: [], context })
    store.write = REPORT_WRITE.Used
    await reports.create(USER, { kind: REPORT_KIND.Problem, text: 'Another', pictures: [], context })
    await reports.create(USER, {
      kind: REPORT_KIND.Problem,
      text: 'my key is sk-abcdefghijklmnopqrstuvwxyz0123456789',
      pictures: [],
      context
    })

    const id = store.written[0]?.id
    expect(result.ok).toBe(true)
    expect(told).toEqual([
      {
        kind: NOTIFICATION_KIND.ReportCreated,
        params: { reportId: id, kind: REPORT_KIND.Payment },
        key: `${NOTIFICATION_KIND.ReportCreated}:${id ?? ''}`
      }
    ])
    expect(JSON.stringify(told)).not.toContain('Maria')
    expect(JSON.stringify(told)).not.toContain('example.com')
  })

  it('refuses a picture that is no JPEG of an avatar size before anything is kept', async () => {
    const { reports, store, files } = reportsOf()
    const text = Buffer.from('not a picture').toString('base64')

    await expect(
      reports.create(USER, { kind: REPORT_KIND.Problem, text: 'It fails', pictures: [PICTURE, text], context })
    ).rejects.toBeInstanceOf(ImageRefused)

    expect(files.calls).toEqual([])
    expect(store.written).toEqual([])
  })

  it('deletes the pictures again when the report is not written: the limit is used, or the store fails', async () => {
    const { reports, store, files } = reportsOf()
    store.write = REPORT_WRITE.Used

    expect(
      await reports.create(USER, { kind: REPORT_KIND.Problem, text: 'It fails', pictures: [PICTURE], context })
    ).toEqual({ ok: false, error: REPORT_FAILURE.ReportsUsed })
    expect(files.files.size).toBe(0)

    store.failing = true
    await expect(
      reports.create(USER, { kind: REPORT_KIND.Problem, text: 'It fails', pictures: [PICTURE], context })
    ).rejects.toThrow('the database is down')
    expect(files.files.size).toBe(0)
  })

  it('deletes the pictures already kept when a later one cannot be, and a deletion that fails is only warned of', async () => {
    const { reports, files } = reportsOf()
    let puts = 0
    const put = files.put.bind(files)
    files.put = (key, bytes, contentType) =>
      ++puts === 2 ? Promise.reject(new FileStorageUnavailable('a timeout')) : put(key, bytes, contentType)

    await expect(
      reports.create(USER, { kind: REPORT_KIND.Problem, text: 'It fails', pictures: [PICTURE, PICTURE], context })
    ).rejects.toBeInstanceOf(FileStorageUnavailable)
    expect(files.files.size).toBe(0)
  })

  it('only warns when a picture of a report that was refused cannot be deleted, and says nothing of the text', async () => {
    const { reports, store, files, warnings } = reportsOf()
    files.failing.add('delete')
    store.write = REPORT_WRITE.Used

    expect(
      await reports.create(USER, { kind: REPORT_KIND.Problem, text: 'It fails', pictures: [PICTURE], context })
    ).toEqual({ ok: false, error: REPORT_FAILURE.ReportsUsed })

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).not.toContain('It fails')
  })

  it('tells why a message is not taken: the limit, the days of a closed report, a report that is not the user’s', async () => {
    const { reports, store } = reportsOf()
    store.found = stored('00000000-0000-4000-8000-0000000003aa', ['First'])

    const reply = (): ReturnType<Reports['reply']> =>
      reports.reply(USER, '00000000-0000-4000-8000-0000000003aa', { text: 'More', pictures: [] })
    store.write = REPORT_WRITE.Used
    expect(await reply()).toEqual({ ok: false, error: REPORT_FAILURE.MessagesUsed })
    store.write = REPORT_WRITE.Closed
    expect(await reply()).toEqual({ ok: false, error: REPORT_FAILURE.Closed })
    store.write = REPORT_WRITE.NotFound
    expect(await reply()).toEqual({ ok: false, error: REPORT_FAILURE.NotFound })
    store.found = null
    expect(await reply()).toEqual({ ok: false, error: REPORT_FAILURE.NotFound })
  })

  it('deletes the pictures again when the store fails to write a message', async () => {
    const { reports, store, files } = reportsOf()
    store.found = stored('00000000-0000-4000-8000-0000000003aa', ['First'])
    store.failing = true

    await expect(
      reports.reply(USER, '00000000-0000-4000-8000-0000000003aa', { text: 'More', pictures: [PICTURE] })
    ).rejects.toThrow('the database is down')

    expect(files.files.size).toBe(0)
  })

  it('cuts a long first message to a title for the list, and reads a report with no message as it is', async () => {
    const { reports, store } = reportsOf()
    store.found = stored('00000000-0000-4000-8000-0000000003aa', ['A very long report. '.repeat(10)])

    const long = await reports.report(USER, '00000000-0000-4000-8000-0000000003aa')

    expect(long?.title).toHaveLength(80)
    expect(long?.title.endsWith('…')).toBe(true)
    store.found = { ...stored('00000000-0000-4000-8000-0000000003aa', []), closedAt: at }
    expect(await reports.report(USER, '00000000-0000-4000-8000-0000000003aa')).toMatchObject({
      title: '',
      answered: false,
      closedAt: at.toISOString()
    })
  })

  it('reads a picture for the user of its report only, and for an admin by the route that checked the permission', async () => {
    const { reports, store, files } = reportsOf()
    const key = 'support/00000000-0000-4000-8000-000000000999.jpg'
    files.files.set(key, { bytes: JPEG, contentType: 'image/jpeg' })

    expect(await reports.pictureOf(USER, key)).toBeNull()
    expect(await reports.pictureForAdmin(key)).toBeNull()
    store.owner = USER
    expect(await reports.pictureOf(USER, key)).toEqual(JPEG)
    expect(await reports.pictureOf('00000000-0000-4000-8000-00000000000b', key)).toBeNull()
    expect(await reports.pictureForAdmin(key)).toEqual(JPEG)
  })
})

describe('the days a closed report may be opened again', () => {
  it('counts them from the closing', () => {
    const closed = new Date(at.getTime() - 13 * DAY_MS)
    expect(reopenableUntil(closed, at, 14)?.toISOString()).toBe(new Date(closed.getTime() + 14 * DAY_MS).toISOString())
    expect(reopenableUntil(new Date(at.getTime() - 14 * DAY_MS), at, 14)).toBeNull()
    expect(reopenableUntil(null, at, 14)).toBeNull()
    expect(reopenableSince(at, 14).toISOString()).toBe(new Date(at.getTime() - 14 * DAY_MS).toISOString())
  })
})
