/**
 * @jest-environment node
 */
import { MAINTENANCE_STATUS, type MaintenanceState } from '@quaerentor/contracts'
import { NextRequest } from 'next/server'
import { isOpenDuringMaintenance, readMaintenance } from '../../src/lib/site/maintenance'
import proxy from '../../src/proxy'

const state = jest.fn<Promise<MaintenanceState>, []>()

jest.mock('../../src/lib/site/maintenance', () => ({
  ...jest.requireActual<object>('../../src/lib/site/maintenance'),
  readMaintenance: (): Promise<MaintenanceState> => state()
}))

const ACTIVE: MaintenanceState = {
  status: MAINTENANCE_STATUS.Active,
  startsAt: '2026-12-24T10:00:00.000Z',
  expectedEnd: null
}

const visit = (path: string): Promise<Response> => proxy(new NextRequest(`http://localhost:3000${path}`))

describe('the maintenance page in the proxy (task 14.6)', () => {
  afterEach(() => {
    state.mockReset()
  })

  it.each(['/uk', '/en/plans', '/uk/privacy', '/en/app/bots', '/uk/sign-up', '/uk/docs/channels'])(
    'shows the maintenance page at %s with the status 503 and a retry time, in the visitor’s language',
    async (path) => {
      state.mockResolvedValue(ACTIVE)

      const response = await visit(path)

      expect(response.status).toBe(503)
      expect(response.headers.get('retry-after')).toBe('300')
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('x-middleware-rewrite')).toBe(`http://localhost:3000/${path.slice(1, 3)}/maintenance`)
    }
  )

  it.each(['/uk/admin', '/en/admin/maintenance', '/uk/sign-in', '/en/sign-in', '/uk/maintenance'])(
    'leaves %s open during a maintenance: an admin gets in to end it',
    async (path) => {
      state.mockResolvedValue(ACTIVE)

      const response = await visit(path)

      expect(response.status).not.toBe(503)
      expect(response.headers.get('x-middleware-rewrite')).toBeNull()
    }
  )

  it('asks the API about the pages that may close only', async () => {
    state.mockResolvedValue(ACTIVE)
    await visit('/uk/admin')
    await visit('/uk/sign-in')
    expect(state).not.toHaveBeenCalled()
  })

  it.each([MAINTENANCE_STATUS.Off, MAINTENANCE_STATUS.Scheduled])(
    'shows the pages while the maintenance is %s',
    async (status) => {
      state.mockResolvedValue({ ...ACTIVE, status })

      expect((await visit('/uk/plans')).headers.get('x-middleware-rewrite')).toBeNull()
    }
  )

  it('names the open paths without their language', () => {
    expect(
      ['/admin', '/admin/users', '/sign-in', '/maintenance', '/administer', '/sign-in-here'].map(
        isOpenDuringMaintenance
      )
    ).toEqual([true, true, true, true, false, false])
  })
})

describe('the reading of the maintenance state', () => {
  const actual = jest.requireActual<{ readMaintenance: typeof readMaintenance }>('../../src/lib/site/maintenance')
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is no maintenance when the API does not answer: a failing API does not shut the website', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'))
    expect(await actual.readMaintenance()).toEqual({
      status: MAINTENANCE_STATUS.Off,
      startsAt: null,
      expectedEnd: null
    })
  })

  it('is no maintenance when the API answers with an error', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ code: 'internal', message: 'The request failed' }, { status: 500 }))
    expect(await actual.readMaintenance()).toEqual({
      status: MAINTENANCE_STATUS.Off,
      startsAt: null,
      expectedEnd: null
    })
  })

  it('is what the API answers', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(ACTIVE))
    expect(await actual.readMaintenance()).toEqual(ACTIVE)
  })
})

describe('the page of an invitation in the proxy (task 27.5)', () => {
  it('goes by as it is: it saves no choice of language and has the link’s language in its address', async () => {
    state.mockResolvedValue({ status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null })
    const response = await proxy(
      new NextRequest(`http://localhost:3000/de/invite/${'A'.repeat(43)}`, { headers: { 'accept-language': 'fr' } })
    )
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(response.headers.get('location')).toBeNull()
    expect(response.headers.get('x-middleware-next')).toBe('1')
  })
})
