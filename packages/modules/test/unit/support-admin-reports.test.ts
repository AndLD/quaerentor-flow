import { REPORT_AUTHOR, REPORT_KIND, REPORT_STATUS, type ReportStatus } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ANSWER_FAILURE, SupportAdminReports } from '../../src/support/application/support-admin-reports.js'
import type {
  AdminReportQuery,
  StoredAdminReport,
  SupportAdminStore
} from '../../src/support/application/support-admin-store.js'

const AT = new Date('2027-01-02T10:00:00.000Z')
const ADMIN = '00000000-0000-4000-8000-0000000000a1'

const stored = (id: string): StoredAdminReport => ({
  id,
  kind: REPORT_KIND.Problem,
  status: REPORT_STATUS.New,
  createdAt: AT,
  updatedAt: AT,
  firstText: 'The bot\n  posts nothing',
  lastAuthor: REPORT_AUTHOR.User,
  account: { id: '00000000-0000-4000-8000-0000000000b2', email: 'ann@example.com', name: null },
  page: '/app/bots',
  browser: 'Firefox',
  bot: null,
  runId: null,
  closedAt: null,
  messages: [
    {
      id: 'm1',
      author: REPORT_AUTHOR.User,
      text: 'The bot posts nothing',
      createdAt: AT,
      pictures: [
        { id: 'p2', key: 'support/b.jpg', position: 1 },
        { id: 'p1', key: 'support/a.jpg', position: 0 }
      ]
    }
  ]
})

function setUp(): {
  notifier: RecordingNotifier
  desk: SupportAdminReports
  store: SupportAdminStore & { queries: AdminReportQuery[]; answers: string[]; statuses: ReportStatus[] }
} {
  const queries: AdminReportQuery[] = []
  const answers: string[] = []
  const statuses: ReportStatus[] = []
  const known = 'known'
  const store = {
    queries,
    answers,
    statuses,
    list: (query: AdminReportQuery) => {
      queries.push(query)
      return Promise.resolve([stored(known)])
    },
    find: (id: string) => Promise.resolve(id === known ? stored(id) : null),
    addAnswer: (id: string, _admin: string, message: { text: string }) => {
      if (id !== known) return Promise.resolve(false)
      answers.push(message.text)
      return Promise.resolve(true)
    },
    setStatus: (id: string, status: ReportStatus) => {
      if (id !== known) return Promise.resolve(null)
      statuses.push(status)
      return Promise.resolve(REPORT_STATUS.New)
    }
  }
  const notifier = new RecordingNotifier()
  return { desk: new SupportAdminReports(store, { now: () => AT }, notifier, () => 'new-id'), store, notifier }
}

describe("the admins' side of the reports (task 18.4)", () => {
  it('lists the reports with a title of one line, at most the board limit, for the filter it is given', async () => {
    const { desk, store } = setUp()

    const { reports } = await desk.list({ status: REPORT_STATUS.New })

    expect(reports).toMatchObject([{ id: 'known', title: 'The bot posts nothing', createdAt: AT.toISOString() }])
    expect(store.queries).toEqual([{ status: REPORT_STATUS.New, limit: 100 }])
  })

  it('reads one report with its pictures in their order as addresses of the service, and nothing for one that is not there', async () => {
    const { desk } = setUp()

    const report = await desk.report('known')

    expect(report?.messages[0]?.pictures).toEqual([
      { url: '/api/files/support/a.jpg' },
      { url: '/api/files/support/b.jpg' }
    ])
    expect(report?.closedAt).toBeNull()
    await expect(desk.report('gone')).resolves.toBeNull()
  })

  it('writes an answer, refuses a key before anything is kept, and says when there is no such report', async () => {
    const { desk, store } = setUp()

    const answered = await desk.answer(ADMIN, 'known', { text: 'We are looking at it' })
    const secret = await desk.answer(ADMIN, 'known', { text: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' })
    const missing = await desk.answer(ADMIN, 'gone', { text: 'Hello' })

    expect(answered.ok).toBe(true)
    expect(secret).toEqual({ ok: false, error: ANSWER_FAILURE.Secret })
    expect(missing).toEqual({ ok: false, error: ANSWER_FAILURE.NotFound })
    expect(store.answers).toEqual(['We are looking at it'])
  })

  it('sets a status and says when there is no such report', async () => {
    const { desk, store } = setUp()

    expect((await desk.setStatus('known', REPORT_STATUS.Resolved)).ok).toBe(true)
    expect(await desk.setStatus('gone', REPORT_STATUS.Resolved)).toEqual({ ok: false, error: ANSWER_FAILURE.NotFound })
    expect(store.statuses).toEqual([REPORT_STATUS.Resolved])
  })

  it('keeps the answer under an id of its own when none is given, and says there is no report when it is gone before it is read back', async () => {
    const { store } = setUp()
    const written: string[] = []
    const vanishing: SupportAdminStore = {
      ...store,
      addAnswer: (_id, _admin, message) => {
        written.push(message.id)
        return Promise.resolve(true)
      },
      find: () => Promise.resolve(null)
    }
    const desk = new SupportAdminReports(vanishing, { now: () => AT }, new RecordingNotifier())

    await expect(desk.answer(ADMIN, 'known', { text: 'Hello' })).resolves.toEqual({
      ok: false,
      error: ANSWER_FAILURE.NotFound
    })
    expect(written[0]).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('tells the user of an answer once, by the report’s id and never a word of the answer', async () => {
    const { desk, notifier } = setUp()

    await desk.answer(ADMIN, 'known', { text: 'A private word of the answer' })

    expect(notifier.told).toEqual([
      {
        userId: '00000000-0000-4000-8000-0000000000b2',
        kind: NOTIFICATION_KIND.ProblemReplied,
        params: { reportId: 'known' },
        key: 'account.problem_replied:new-id'
      }
    ])
    expect(JSON.stringify(notifier.told)).not.toContain('private word')
  })

  it('tells once of an answer that also sets the status, naming the status, and nothing of a status that stayed', async () => {
    const { desk, notifier, store } = setUp()

    await desk.answer(ADMIN, 'known', { text: 'Fixed', status: REPORT_STATUS.Resolved })
    await desk.answer(ADMIN, 'known', { text: 'Still new', status: REPORT_STATUS.New })

    expect(store.statuses).toEqual([REPORT_STATUS.Resolved, REPORT_STATUS.New])
    expect(notifier.told.map(({ kind, params }) => [kind, params])).toEqual([
      [NOTIFICATION_KIND.ProblemReplied, { reportId: 'known', status: REPORT_STATUS.Resolved }],
      [NOTIFICATION_KIND.ProblemReplied, { reportId: 'known' }]
    ])
  })

  it('tells the user of a change of the status, and of no other: not of one that stayed, not of a key, not of a missing report', async () => {
    const { desk, notifier } = setUp()

    await desk.setStatus('known', REPORT_STATUS.Resolved)
    await desk.setStatus('known', REPORT_STATUS.New)
    await desk.setStatus('gone', REPORT_STATUS.Resolved)
    await desk.answer(ADMIN, 'known', { text: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' })
    await desk.answer(ADMIN, 'gone', { text: 'Hello' })

    expect(notifier.told).toEqual([
      {
        userId: '00000000-0000-4000-8000-0000000000b2',
        kind: NOTIFICATION_KIND.ReportStatusChanged,
        params: { reportId: 'known', status: REPORT_STATUS.Resolved },
        key: `account.report_status:known:resolved:${String(AT.getTime())}`
      }
    ])
  })
})
