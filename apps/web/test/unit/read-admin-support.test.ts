/**
 * @jest-environment node
 */
import {
  readIncidentCleanup,
  readSupportIncident,
  readSupportIncidents,
  readSupportReport,
  readSupportReports
} from '../../src/lib/admin/read-admin'

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: 'abc' }) })
}))

jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('uk') }))

jest.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ID = '00000000-0000-4000-8000-0000000000b1'
const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let routes: Record<string, () => Response>

beforeEach(() => {
  routes = {}
  globalThis.fetch = ((input: Request) =>
    Promise.resolve(
      (routes[`${input.method} ${new URL(input.url).pathname}`] ?? (() => answer(500, {})))()
    )) as typeof fetch
})

describe('the board of support, asked of the API on the server (task 18.4)', () => {
  it('reads the lists and the clean-up', async () => {
    routes['POST /api/admin/support/reports/search'] = () => answer(200, { reports: [] })
    routes['POST /api/admin/support/incidents/search'] = () => answer(200, { incidents: [] })
    routes['GET /api/admin/support/cleanup'] = () => answer(200, { enabled: true, days: 90 })

    expect(await readSupportReports()).toEqual({ reports: [] })
    expect(await readSupportIncidents()).toEqual({ incidents: [] })
    expect(await readIncidentCleanup()).toEqual({ enabled: true, days: 90 })
  })

  it('reads one report and one incident, and nothing for one that is not there', async () => {
    routes[`GET /api/admin/support/reports/${ID}`] = () => answer(200, { id: ID })
    routes[`GET /api/admin/support/incidents/${ID}`] = () => answer(200, { id: ID })

    expect(await readSupportReport(ID)).toEqual({ id: ID })
    expect(await readSupportIncident(ID)).toEqual({ id: ID })

    routes[`GET /api/admin/support/reports/${ID}`] = () => answer(404, { code: 'not_found', message: 'No such report' })
    routes[`GET /api/admin/support/incidents/${ID}`] = () =>
      answer(404, { code: 'not_found', message: 'No such incident' })
    expect(await readSupportReport(ID)).toBeNull()
    expect(await readSupportIncident(ID)).toBeNull()
  })

  it('throws when the API fails', async () => {
    await expect(readSupportReports()).rejects.toThrow('500')
  })
})
