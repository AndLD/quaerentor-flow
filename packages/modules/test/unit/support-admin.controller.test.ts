import { NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { AUDIT_ACTION, AUDIT_TARGET, type SupportReport } from '@quaerentor/contracts'
import { failed, succeeded } from '@quaerentor/kernel'
import { type AuditedCall, auditedOf } from '../../src/access/index.js'
import type { User } from '../../src/accounts/index.js'
import type { Incidents } from '../../src/support/application/incidents.js'
import type { StoredIncident } from '../../src/support/application/incident-store.js'
import { ANSWER_FAILURE, type SupportAdminReports } from '../../src/support/application/support-admin-reports.js'
import { SupportAdminController } from '../../src/support/interfaces/support-admin.controller.js'

const ID = '00000000-0000-4000-8000-0000000000b1'
const ADMIN = { id: '00000000-0000-4000-8000-0000000000a1' } as User
const AT = new Date('2027-01-02T10:00:00.000Z')
const REPORT = { id: ID, title: 'It fails' } as SupportReport
const INCIDENT: StoredIncident = {
  id: ID,
  source: 'stage',
  kind: 'TypeError',
  place: 'search',
  fingerprint: 'stage:TypeError:search',
  status: 'open',
  severity: 'high',
  severityByHand: true,
  count: 2,
  firstAt: AT,
  lastAt: AT,
  closedAt: null,
  sentryIssue: null,
  assigneeId: null,
  users: 1,
  bots: 0
}

function controller(reports: Partial<SupportAdminReports>, incidents: Partial<Incidents>): SupportAdminController {
  return new SupportAdminController(reports as SupportAdminReports, incidents as Incidents)
}

describe('the routes of the admins’ board of support (task 18.4)', () => {
  it('says there is no such report for a report that is not there, and gives the one that is', async () => {
    const found = controller({ report: (id) => Promise.resolve(id === ID ? REPORT : null) }, {})

    await expect(found.report(ID)).resolves.toBe(REPORT)
    await expect(found.report('other')).rejects.toBeInstanceOf(NotFoundException)
  })

  it('answers and sets a status, and refuses with the form’s own code a key and with 404 a report that is not there', async () => {
    const desk = controller(
      {
        answer: (_admin, id, { text }) =>
          Promise.resolve(
            id !== ID
              ? failed(ANSWER_FAILURE.NotFound)
              : text.startsWith('sk-')
                ? failed(ANSWER_FAILURE.Secret)
                : succeeded(REPORT)
          ),
        setStatus: (id) => Promise.resolve(id === ID ? succeeded(REPORT) : failed(ANSWER_FAILURE.NotFound))
      },
      {}
    )

    await expect(desk.answer(ADMIN, ID, { text: 'Hello' })).resolves.toBe(REPORT)
    await expect(desk.answer(ADMIN, ID, { text: 'sk-abc' })).rejects.toBeInstanceOf(UnprocessableEntityException)
    await expect(desk.answer(ADMIN, 'other', { text: 'Hello' })).rejects.toBeInstanceOf(NotFoundException)
    await expect(desk.setStatus(ID, { status: 'resolved' })).resolves.toBe(REPORT)
    await expect(desk.setStatus('other', { status: 'resolved' })).rejects.toBeInstanceOf(NotFoundException)
  })

  it('reads an incident with its reach, sets its severity, and says there is none for an id that is not one', async () => {
    const known = (id: string): Promise<StoredIncident | null> => Promise.resolve(id === ID ? INCIDENT : null)
    const board = controller(
      {},
      {
        find: known,
        setSeverity: (id) => known(id),
        reach: () =>
          Promise.resolve([{ userId: ADMIN.id, email: null, name: null, bot: null, firstAt: AT, lastAt: AT }]),
        list: () => Promise.resolve([INCIDENT])
      }
    )

    await expect(board.incident(ID)).resolves.toMatchObject({ id: ID, reach: [{ user: { id: ADMIN.id } }] })
    await expect(board.setSeverity(ID, { severity: 'high' })).resolves.toMatchObject({ severity: 'high' })
    await expect(board.incident('other')).rejects.toBeInstanceOf(NotFoundException)
    await expect(board.setSeverity('other', { severity: 'low' })).rejects.toBeInstanceOf(NotFoundException)
    await expect(board.searchIncidents({ severity: 'high' })).resolves.toMatchObject({
      incidents: [{ id: ID, reach: [] }]
    })
  })

  it('reads and sets the clean-up with the admin who set it', async () => {
    const set: unknown[] = []
    const board = controller(
      {},
      {
        cleanup: () => Promise.resolve({ enabled: true, days: 90 }),
        setCleanup: (cleanup, admin) => {
          set.push([cleanup, admin])
          return Promise.resolve(cleanup)
        }
      }
    )

    await expect(board.cleanup()).resolves.toEqual({ enabled: true, days: 90 })
    await expect(board.setCleanup(ADMIN, { enabled: false, days: 7 })).resolves.toEqual({ enabled: false, days: 7 })
    expect(set).toEqual([[{ enabled: false, days: 7 }, ADMIN.id]])
  })

  it('lists the reports for a filter', async () => {
    const asked: unknown[] = []
    const board = controller(
      {
        list: (filter) => {
          asked.push(filter)
          return Promise.resolve({ reports: [] })
        }
      },
      {}
    )

    await expect(board.searchReports({ status: 'new' })).resolves.toEqual({ reports: [] })
    expect(asked).toEqual([{ status: 'new' }])
  })

  it('audits each change by the report or the incident, with what was set, and never the text of an answer', () => {
    const audited = (name: keyof SupportAdminController): ReturnType<typeof auditedOf> =>
      auditedOf(Reflect.get(SupportAdminController.prototype, name))
    const call = (params: object, body: object = {}): AuditedCall => ({ params, body }) as unknown as AuditedCall

    expect(audited('answer')?.action).toBe(AUDIT_ACTION.SupportAnswer)
    expect(audited('answer')?.of(call({ reportId: ID }, { text: 'a secret answer' }))).toEqual({
      type: AUDIT_TARGET.SupportReport,
      id: ID
    })
    expect(audited('answer')?.of(call({}))).toMatchObject({ id: null })
    expect(audited('answer')?.of(call({ reportId: ID }, { text: 'a secret answer', status: 'resolved' }))).toEqual({
      type: AUDIT_TARGET.SupportReport,
      id: ID,
      change: { status: 'resolved' }
    })
    expect(audited('setStatus')?.action).toBe(AUDIT_ACTION.SupportReportStatus)
    expect(audited('setStatus')?.of(call({ reportId: ID }, { status: 'resolved' }))).toEqual({
      type: AUDIT_TARGET.SupportReport,
      id: ID,
      change: { status: 'resolved' }
    })
    expect(audited('setStatus')?.of(call({}))).toMatchObject({ id: null })
    expect(audited('setSeverity')?.action).toBe(AUDIT_ACTION.SupportIncidentSeverity)
    expect(audited('setSeverity')?.of(call({ incidentId: ID }, { severity: 'low' }))).toEqual({
      type: AUDIT_TARGET.Incident,
      id: ID,
      change: { severity: 'low' }
    })
    expect(audited('setSeverity')?.of(call({}))).toMatchObject({ id: null })
    expect(audited('setCleanup')?.action).toBe(AUDIT_ACTION.SupportCleanup)
    expect(audited('setCleanup')?.of(call({}, { enabled: false, days: 7 }))).toEqual({
      type: AUDIT_TARGET.IncidentCleanup,
      id: null,
      change: { enabled: false, days: 7 }
    })
  })
})
