import type { Account, AdminBotVersionDetail, AdminBotVersionPage, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import AdminVersionPage from '../../src/app/[locale]/admin/bots/[botId]/versions/[version]/page'
import AdminVersionsPage from '../../src/app/[locale]/admin/bots/[botId]/versions/page'
import { readBotVersion, readBotVersions } from '../../src/lib/admin/read-admin'
import { renderIn } from './render'

// The pages of a bot's versions in the admin area and their reading of the API (I-205).

const BOT = '00000000-0000-4000-8000-0000000000b1'
const RUN = '00000000-0000-4000-8000-0000000000f1'
const ADMIN = '00000000-0000-4000-8000-0000000000ad'
const at = '2026-12-26T10:00:00.000Z'
const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string, unknown]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      POST: (path: string, options: unknown) => mockPost(path, options),
      GET: (path: string, options: unknown) => mockGet(path, options)
    })
}))
jest.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) => {
    const { createTranslator } = jest.requireActual<typeof import('next-intl')>('next-intl')
    const { messages } = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
    return Promise.resolve(
      createTranslator({ locale: 'en', messages: messages.en, namespace: namespace as 'AdminBots' })
    )
  }
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/bots',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT FOUND')
  }
}))

const admin = {
  id: ADMIN,
  email: 'admin@example.com',
  language: 'en',
  timeZone: 'UTC',
  access: 'active',
  eraseAt: null
} as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ADMIN, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const page: AdminBotVersionPage = {
  next: 1,
  versions: [
    {
      version: 2,
      at,
      maker: 'admin',
      first: false,
      areas: ['sources'],
      unreadable: false,
      admin: { id: ADMIN, email: 'admin@example.com' }
    }
  ]
}
const detail: AdminBotVersionDetail = {
  version: 2,
  at,
  maker: 'admin',
  first: false,
  areas: ['sources'],
  unreadable: false,
  admin: { id: ADMIN, email: 'admin@example.com' },
  changes: [{ area: 'sources', removed: [], added: [{ key: 'feed', value: '', private: true }] }],
  sites: {
    known: true,
    added: [{ kind: 'outlet', address: 'found.example', private: false, runId: RUN }],
    removed: []
  },
  previous: 1
}
const params = (version = '2'): Promise<{ locale: string; botId: string; version: string }> =>
  Promise.resolve({ locale: 'en', botId: BOT, version })

beforeEach(() => {
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.BotsView, PERMISSION.RunsView]))
  mockPost.mockResolvedValue({ data: page, response: { status: 200 } })
  mockGet.mockResolvedValue({ data: detail, response: { status: 200 } })
})

describe("the admin area's page of the versions of a bot", () => {
  it('lists them with the admin named, and links the older ones by the cursor', async () => {
    renderIn('en', await AdminVersionsPage({ params: params(), searchParams: Promise.resolve({}) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Versions of the settings' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Version 2' })).toHaveAttribute('href', `/en/admin/bots/${BOT}/versions/2`)
    expect(screen.getByRole('link', { name: 'admin@example.com' })).toHaveAttribute('href', `/en/admin/users/${ADMIN}`)
    expect(screen.getByRole('link', { name: 'Older versions' })).toHaveAttribute(
      'href',
      `/en/admin/bots/${BOT}/versions?after=1`
    )
    expect(mockPost).toHaveBeenCalledWith('/admin/bots/{botId}/versions/search', expect.objectContaining({ body: {} }))
  })

  it('asks for the page after a cursor, and for the first page when the cursor is none that a version can be', async () => {
    await AdminVersionsPage({ params: params(), searchParams: Promise.resolve({ after: '7' }) })
    await AdminVersionsPage({ params: params(), searchParams: Promise.resolve({ after: '99999999999' }) })
    await AdminVersionsPage({ params: params(), searchParams: Promise.resolve({ after: 'abc' }) })

    expect(mockPost.mock.calls.map(([, options]) => (options as { body: unknown }).body)).toEqual([
      { after: 7 },
      {},
      {}
    ])
  })

  it('is not there for a bot that is not there, or for an admin who may not see bots', async () => {
    mockPost.mockResolvedValue({ response: { status: 404 } })
    await expect(AdminVersionsPage({ params: params(), searchParams: Promise.resolve({}) })).rejects.toThrow(
      'NOT FOUND'
    )

    mockAccess.mockResolvedValue(access([PERMISSION.RunsView]))
    await expect(AdminVersionsPage({ params: params(), searchParams: Promise.resolve({}) })).rejects.toThrow(
      'NOT FOUND'
    )
  })
})

describe("the admin area's page of one version of a bot", () => {
  it('opens it, a private source with no address, the run linked for an admin who may see runs', async () => {
    renderIn('en', await AdminVersionPage({ params: params() }))

    expect(screen.getByRole('heading', { level: 1, name: 'Version 2' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All the versions' })).toHaveAttribute(
      'href',
      `/en/admin/bots/${BOT}/versions`
    )
    expect(screen.getByTestId('version-change-sources')).toHaveTextContent('its user keeps private')
    expect(screen.getByRole('link', { name: 'The run that found it' })).toHaveAttribute(
      'href',
      `/en/admin/bots/${BOT}/runs/${RUN}`
    )
    expect(screen.getByRole('link', { name: 'The version before it: 1' })).toHaveAttribute(
      'href',
      `/en/admin/bots/${BOT}/versions/1`
    )
    expect(mockGet).toHaveBeenCalledWith(
      '/admin/bots/{botId}/versions/{version}',
      expect.objectContaining({ params: { path: { botId: BOT, version: '2' } } })
    )
  })

  it('links no run to an admin who may not see runs', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))

    renderIn('en', await AdminVersionPage({ params: params() }))

    expect(screen.queryByRole('link', { name: 'The run that found it' })).toBeNull()
  })

  it.each(['0', 'abc', '2.5', '2147483648', '-1'])('is not there for the version %s', async (version) => {
    await expect(AdminVersionPage({ params: params(version) })).rejects.toThrow('NOT FOUND')
  })

  it('is not there for a version or a bot that is not there, or for an admin who may not see bots', async () => {
    mockGet.mockResolvedValue({ response: { status: 404 } })
    await expect(AdminVersionPage({ params: params() })).rejects.toThrow('NOT FOUND')

    mockGet.mockResolvedValue({ data: detail, response: { status: 200 } })
    mockAccess.mockResolvedValue(access([]))
    await expect(AdminVersionPage({ params: params() })).rejects.toThrow('NOT FOUND')
  })
})

describe("the admin area's reading of the versions", () => {
  it('asks the page after a cursor, and names an answer that is neither the data nor a 404, for the error page', async () => {
    await readBotVersions(BOT, 5)
    expect(mockPost).toHaveBeenCalledWith(
      '/admin/bots/{botId}/versions/search',
      expect.objectContaining({ body: { after: 5 } })
    )

    mockPost.mockResolvedValue({ response: { status: 500 } })
    mockGet.mockResolvedValue({ response: { status: 500 } })
    await expect(readBotVersions(BOT)).rejects.toThrow('500')
    await expect(readBotVersion(BOT, 2)).rejects.toThrow('500')
  })
})
