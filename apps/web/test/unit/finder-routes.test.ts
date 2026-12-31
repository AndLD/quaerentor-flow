import {
  BOT_STANDING,
  CONTENT_KEY,
  type Limits,
  type OwnAccess,
  PERMISSION,
  type Permission
} from '@quaerentor/contracts'
import type { FinderAnswer } from '../../src/lib/finder/types'
import { GET as cabinetRoute } from '../../src/app/[locale]/app/finder/route'
import { GET as adminRoute } from '../../src/app/[locale]/admin/finder/route'

// The integration of the header search's server side (I-246): the routes over the reads of the API, as the browser calls them. What an admin with one
// permission, and a guest of each role in a shared bot, is sent names nothing else.

let mockSession: string | undefined
let mockAccess: OwnAccess
let mockOwn: { id: string; name: string }[]
let mockShared: { id: string; name: string; access: string }[]
let mockLimits: Limits
let mockLibrary: 'visible' | null

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => (mockSession === undefined ? undefined : { value: mockSession }) })
}))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => Promise.resolve(mockAccess) }))
jest.mock('../../src/lib/bots/read-bots', () => ({ readBots: () => Promise.resolve(mockOwn) }))
jest.mock('../../src/lib/bots/read-standing', () => ({ readSharing: () => Promise.resolve({ shared: mockShared }) }))
jest.mock('../../src/lib/limits/read-limits', () => ({ readLimits: () => Promise.resolve({ limits: mockLimits }) }))
jest.mock('../../src/lib/site/content', () => ({ readContentAccessOf: () => Promise.resolve(mockLibrary) }))

const LIMITS: Limits = {
  bots: 3,
  topicsPerBot: 5,
  runsPer24Hours: 4,
  fixedItemsPerBot: 5,
  retentionDays: 30,
  dataRequestTestsPerDay: 5,
  sentenceLength: 200,
  guestsPerBot: 2
}

const asAdmin = (permissions: Permission[], secondFactor = true): OwnAccess => ({
  roles: [],
  permissions,
  secondFactor
})
const params = (locale: string): { params: Promise<{ locale: string }> } => ({ params: Promise.resolve({ locale }) })
const ask = async (route: typeof adminRoute, locale = 'en'): Promise<Response> =>
  route(new Request('http://localhost/finder'), params(locale))
const answerOf = async (response: Response): Promise<FinderAnswer> => (await response.json()) as FinderAnswer

beforeEach(() => {
  mockSession = 'secret'
  mockAccess = asAdmin([])
  mockOwn = []
  mockShared = []
  mockLimits = LIMITS
  mockLibrary = 'visible'
})

describe('the route of the admin area’s search', () => {
  it('sends an admin with one permission the pages of that permission, and no name of any other page', async () => {
    mockAccess = asAdmin([PERMISSION.AuditView])
    const response = await ask(adminRoute)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const text = JSON.stringify(await response.clone().json())
    const answer = await answerOf(response)
    expect(answer.items.map(({ href }) => href)).toEqual(['/admin', '/admin/audit'])
    expect(answer.bots).toEqual([])
    for (const other of ['Roles', 'Users', 'Maintenance', 'Defaults', 'Notice', 'Website texts', '/app'])
      expect(text).not.toContain(other)
  })

  it('writes the texts in the language of the address', async () => {
    mockAccess = asAdmin([PERMISSION.AuditView])
    expect((await answerOf(await ask(adminRoute, 'uk'))).items[1]?.name).toBe('Журнал дій')
  })

  it.each([
    ['no session', () => (mockSession = undefined), 'en', 401],
    ['no role', () => (mockAccess = asAdmin([])), 'en', 403],
    ['no second factor', () => (mockAccess = asAdmin([PERMISSION.AuditView], false)), 'en', 403],
    ['a language that is not offered', () => undefined, 'xx', 404]
  ])('refuses %s, and sends no list', async (_name, set, locale, status) => {
    mockAccess = asAdmin([PERMISSION.AuditView])
    set()
    const response = await ask(adminRoute, locale)
    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({})
  })
})

describe('the route of the cabinet’s search', () => {
  const hrefsOf = (answer: FinderAnswer): string[] => answer.items.map(({ href }) => href)

  it.each([
    [
      BOT_STANDING.Viewer,
      '/app/bots/{bot}/search',
      ['/app/bots/{bot}/draft', '/app/bots/{bot}/channels', '/app/bots/{bot}/keys']
    ],
    [BOT_STANDING.Editor, '/app/bots/{bot}/draft', ['/app/bots/{bot}/channels', '/app/bots/{bot}/keys']],
    [BOT_STANDING.Manager, '/app/bots/{bot}/channels', ['/app/bots/{bot}/search#topics-none']]
  ] as const)(
    'sends a guest who is a %s the places that the role opens in the shared bot, and not the others',
    async (access, opens, shuts) => {
      mockShared = [{ id: 'shared-bot', name: 'Of another', access }]
      const answer = await answerOf(await ask(cabinetRoute))
      expect(answer.bots).toEqual([{ id: 'shared-bot', name: 'Of another' }])
      expect(hrefsOf(answer)).toContain(opens)
      for (const href of shuts) expect(hrefsOf(answer)).not.toContain(href)
      // Never a place that asks for the owner, nor a page of the admin area
      expect(hrefsOf(answer)).not.toContain('/app/bots/{bot}#delete')
      expect(hrefsOf(answer)).not.toContain('/app/bots/{bot}#share')
      expect(hrefsOf(answer).some((href) => href.startsWith('/admin'))).toBe(false)
      expect(answer.items.find(({ href }) => href === '/app/bots/{bot}/search')?.bots).toEqual([0])
    }
  )

  it('sends the owner every place of their bots, by name, and the library only while its switch is on', async () => {
    mockOwn = [
      { id: 'one', name: 'First' },
      { id: 'two', name: 'Second' }
    ]
    const owner = await answerOf(await ask(cabinetRoute))
    expect(owner.bots.map(({ name }) => name)).toEqual(['First', 'Second'])
    expect(hrefsOf(owner)).toEqual(
      expect.arrayContaining(['/app/bots/{bot}#delete', '/app/bots/{bot}#share', '/bots-library'])
    )
    expect(owner.items.find(({ href }) => href === '/app/bots/{bot}#delete')?.bots).toEqual([0, 1])
    mockLibrary = null
    expect(hrefsOf(await answerOf(await ask(cabinetRoute)))).not.toContain('/bots-library')
    expect(CONTENT_KEY.BotsLibrary).toBe('bots-library')
  })

  it('refuses a visitor with no session, and a language that is not offered', async () => {
    mockSession = undefined
    expect((await ask(cabinetRoute)).status).toBe(401)
    expect((await ask(cabinetRoute, 'xx')).status).toBe(404)
  })
})
