import type {
  Account,
  AdminUser,
  AdminUserDetail,
  AdminUserList,
  LimitOverride,
  OwnAccess,
  Permission
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import UsersPage from '../../src/app/[locale]/admin/users/page'
import UserPage from '../../src/app/[locale]/admin/users/[userId]/page'
import { type Asked, json, refusal, stubApi } from './api-stub'
import type { Locale } from '../../src/i18n/locales'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      GET: (path: string) => mockGet(path),
      POST: (path: string, init: unknown) => mockPost(path, init)
    })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/users',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  // A zone that is not UTC, by the old name a browser may still give: every time and date is written in it (I-132)
  timeZone: 'Europe/Kiev'
} as Account
const ID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const user = (id: string, email: string, rest: Partial<AdminUser> = {}): AdminUser => ({
  id,
  email,
  name: null,
  access: 'active',
  plan: 'free',
  admin: false,
  tags: [],
  createdAt: '2026-12-17T10:00:00.000Z',
  ...rest
})
const NONE: LimitOverride = {
  bots: null,
  topicsPerBot: null,
  runsPer24Hours: null,
  fixedItemsPerBot: null,
  retentionDays: null,
  dataRequestTestsPerDay: null,
  sentenceLength: null,
  guestsPerBot: null
}
const usage = {
  plan: 'free',
  botsUsed: 1,
  runsUsed: 1,
  runsLeft: 1,
  limits: {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20,
    sentenceLength: 500,
    guestsPerBot: 1
  }
}
const detail = (rest: Partial<AdminUser> = {}, override = NONE): AdminUserDetail => ({
  user: user(OTHER, 'bob@example.com', rest),
  bots: [{ id: ID, name: 'Energy news', state: 'active', updatedAt: '2026-12-17T10:00:00.000Z' }],
  limits: { usage, override },
  testMode: { closed: false },
  serviceKeys: { on: false, regionHint: false },
  legalAcceptances: [],
  publishRight: { mayPublish: true, reason: null, publishedBots: 0 }
})
const params = (userId = OTHER): Promise<{ locale: string; userId: string }> =>
  Promise.resolve({ locale: 'en', userId })

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockPost.mockResolvedValue({
    data: { users: [user(ID, 'ann@example.com', { name: 'Ann' })], next: null },
    response: { status: 200 }
  })
  // The page of the users also reads the tags of users, which the page of a user's tags does by the browser
  mockGet.mockImplementation((path) =>
    Promise.resolve({ data: path === '/admin/user-tags' ? { tags: [] } : detail(), response: { status: 200 } })
  )
})

/** What a page wrote, not what it read: a page with the limits reads the presets of limits at once. */
const writes = (asked: readonly Asked[]): Asked[] => asked.filter(({ method }) => method !== 'GET')

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('the users page', () => {
  it('writes the day a user signed up in the admin’s zone: 23:30 UTC is already the next day in Kyiv (I-132)', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    mockPost.mockResolvedValue({
      data: { users: [user(ID, 'ann@example.com', { createdAt: '2026-12-17T23:30:00.000Z' })], next: null },
      response: { status: 200 }
    })
    renderIn('en', await UsersPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByText('Dec 18, 2026')).toBeInTheDocument()
  })

  it('does not exist without users.view, and lists the users with a link to each', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage]))
    await expect(UsersPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')

    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    renderIn('en', await UsersPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByRole('rowheader', { name: 'ann@example.com' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Users' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Email',
      'Name',
      'Access',
      'Plan',
      'Signed up',
      'Admin',
      'Tags',
      'Actions'
    ])
    expect(screen.getByText('Ann')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open ann@example.com' })).toHaveAttribute('href', `/en/admin/users/${ID}`)
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('searches, and shows the next page after the first when asked', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    const cursor = { createdAt: '2026-12-17T10:00:00.000Z', id: ID }
    const answers: AdminUserList[] = [
      { users: [user(ID, 'ann@example.com', { admin: true })], next: cursor },
      { users: [user(OTHER, 'ann2@example.com', { access: 'blocked' })], next: null },
      { users: [], next: null }
    ]
    const asked = stubApi({
      'POST /api/admin/users/search': () => json(answers.shift())
    })
    mockPost.mockResolvedValue({ data: { users: [], next: null }, response: { status: 200 } })
    renderIn('en', await UsersPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByText('No user matches the search.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Email, name or id'), { target: { value: 'ann' } })
    press('Search')
    await screen.findByRole('rowheader', { name: 'ann@example.com' })
    expect(asked[0]).toMatchObject({ method: 'POST', body: { search: 'ann' } })
    expect(screen.getByRole('cell', { name: 'Yes' })).toBeInTheDocument()

    // The next page is of the search that was made, not of what has been typed since
    fireEvent.change(screen.getByLabelText('Email, name or id'), { target: { value: 'other' } })
    press('Show more')
    await screen.findByRole('rowheader', { name: 'ann2@example.com' })
    expect(asked[1]).toMatchObject({ body: { search: 'ann', after: cursor } })
    expect(screen.getByText('Blocked')).toBeInTheDocument()
    expect(screen.getAllByRole('rowheader')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()

    press('Search')
    await screen.findByText('No user matches the search.')
  })
})

describe("a user's page", () => {
  it.each<[Locale, string, string, string, string]>([
    [
      'en',
      'Accepted legal texts',
      'Terms of use, version 2026-11-01',
      'Privacy policy, version 2026-12-22',
      'Nothing accepted yet.'
    ],
    [
      'uk',
      'Прийняті юридичні тексти',
      'Умови користування, версія 2026-11-01',
      'Політика конфіденційності, версія 2026-12-22',
      'Ще нічого не прийнято.'
    ]
  ])(
    'lists in %s the versions of the legal texts the user accepted, with the time, and tells when there are none (I-152)',
    async (locale, title, terms, privacy, none) => {
      mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
      mockGet.mockResolvedValue({
        data: {
          ...detail(),
          legalAcceptances: [
            { document: 'terms', version: '2026-11-01', acceptedAt: '2026-12-17T23:30:00.000Z' },
            { document: 'privacy', version: '2026-12-22', acceptedAt: '2026-12-22T09:00:00.000Z' }
          ]
        },
        response: { status: 200 }
      })
      renderIn(locale, await UserPage({ params: Promise.resolve({ locale, userId: OTHER }) }))

      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
      expect(screen.getByText(terms)).toBeInTheDocument()
      expect(screen.getByText(privacy)).toBeInTheDocument()
      // The time is the admin's zone's, with its offset
      expect(document.querySelectorAll('time[datetime="2026-12-17T23:30:00.000Z"]')).toHaveLength(1)
      expect(screen.queryByText(none)).not.toBeInTheDocument()
    }
  )

  it('lists the bots that others shared with the user, and gives bots.manage the button that ends an access (task 22.5)', async () => {
    const sharedBot = {
      botId: '00000000-0000-4000-8000-0000000000b1',
      botName: 'Shared news',
      ownerId: '00000000-0000-4000-8000-0000000000c1',
      ownerName: 'Cora',
      ownerEmail: null,
      access: 'viewer',
      since: '2026-12-27T10:00:00.000Z',
      resting: false
    }
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/admin/users/{userId}/shared-bots' ? { bots: [sharedBot] } : detail(),
        response: { status: 200 }
      })
    )
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    const viewer = renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByRole('link', { name: 'Shared news' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'End the access of Shared news' })).not.toBeInTheDocument()
    viewer.unmount()

    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.BotsManage]))
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByRole('button', { name: 'End the access of Shared news' })).toBeInTheDocument()
  })

  it('gives an admin with plans.manage the card of the plan, with the plans of the catalog, and no one else (task 17.10)', async () => {
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data:
          path === '/admin/plans'
            ? {
                plans: [
                  { id: 'free', name: 'Free' },
                  { id: 'custom', name: 'Contact sales' }
                ]
              }
            : path === '/admin/users/{userId}/shared-bots'
              ? { bots: [] }
              : detail(),
        response: { status: 200 }
      })
    )
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    const viewer = renderIn('en', await UserPage({ params: params() }))
    expect(screen.queryByRole('form', { name: 'Give a plan for nothing' })).not.toBeInTheDocument()
    viewer.unmount()

    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.PlansManage]))
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByRole('form', { name: 'Give a plan for nothing' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Contact sales' })).toBeInTheDocument()
  })

  it('shows the page of a user whose shared bots cannot be read as one with none (task 22.5)', async () => {
    mockGet.mockImplementation((path) =>
      Promise.resolve(
        path === '/admin/users/{userId}/shared-bots'
          ? { response: { status: 404 } }
          : { data: detail(), response: { status: 200 } }
      )
    )
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))

    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByText('No bot is shared with this user.')).toBeInTheDocument()
  })

  it('tells that a user accepted nothing yet (I-152)', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByText('Nothing accepted yet.')).toBeInTheDocument()
  })

  it('writes the day the user signed up in the admin’s zone (I-132)', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    mockGet.mockResolvedValue({ data: detail({ createdAt: '2026-12-17T23:30:00.000Z' }), response: { status: 200 } })
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByText(/Dec 18, 2026/)).toBeInTheDocument()
  })

  it('is not found for a user who is not there, or for an admin without users.view', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    mockGet.mockResolvedValue({ response: { status: 404 } })
    await expect(UserPage({ params: params() })).rejects.toThrow('NOT_FOUND')

    mockAccess.mockResolvedValue(access([PERMISSION.UsersManage]))
    await expect(UserPage({ params: params() })).rejects.toThrow('NOT_FOUND')
  })

  it("shows the user's bots and usage, and a viewer has neither the block nor the limits", async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByRole('heading', { name: 'bob@example.com' })).toBeInTheDocument()
    expect(screen.getByText('Energy news')).toBeInTheDocument()
    expect(screen.getByText('Bots: 1 of 1')).toBeInTheDocument()
    expect(screen.getByText('Runs in the last 24 hours: 1 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Block' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the limits' })).not.toBeInTheDocument()
  })

  it("leads to the user's reader for an admin who holds readers.view, and to no one else (task 27.3)", async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.ReadersView]))
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByRole('link', { name: "Readers: this account in the service's bot" })).toHaveAttribute(
      'href',
      `/en/admin/readers?account=${OTHER}`
    )
  })

  it('has no way to the readers for an admin who may not read them (task 27.3)', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.queryByRole('link', { name: /Readers:/ })).not.toBeInTheDocument()
  })

  it("leads to the user's rows of the billing page for an admin who holds billing.view, and to no one else (task 17.8)", async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.BillingView]))
    const { unmount } = renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByRole('link', { name: 'Billing of this user' })).toHaveAttribute(
      'href',
      `/en/admin/billing?user=${OTHER}`
    )
    unmount()

    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.queryByRole('link', { name: 'Billing of this user' })).not.toBeInTheDocument()
  })

  it('blocks after a confirmation, shows the block with its paused bot, and unblocks', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersManage]))
    const base = detail({ access: 'blocked' })
    const blocked = {
      ...base,
      bots: base.bots.map((bot) => ({ ...bot, state: 'paused' as const, pauseReason: 'blocked' as const }))
    }
    const asked = stubApi({
      [`PUT /api/admin/users/${OTHER}/block`]: () => json(blocked),
      [`DELETE /api/admin/users/${OTHER}/block`]: () => json(detail())
    })
    renderIn('en', await UserPage({ params: params() }))

    press('Block')
    press('Cancel')
    expect(writes(asked)).toEqual([])
    press('Block')
    press('Block bob@example.com now')
    await screen.findByText('This user is blocked.')
    expect(screen.getByText(/paused by the block/)).toBeInTheDocument()
    expect(writes(asked)).toEqual([{ method: 'PUT', path: `/api/admin/users/${OTHER}/block`, body: undefined }])

    press('Unblock')
    await waitFor(() => {
      expect(screen.queryByText('This user is blocked.')).not.toBeInTheDocument()
    })
    expect(writes(asked)[1]).toMatchObject({ method: 'DELETE' })
  })

  it('has no block for an admin or a user on the waiting list, and tells why', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersManage]))
    mockGet.mockResolvedValue({ data: detail({ admin: true }), response: { status: 200 } })
    const first = renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByText(/holds a role of the admin area, so they are not blocked/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Block' })).not.toBeInTheDocument()
    first.unmount()

    mockGet.mockResolvedValue({ data: detail({ access: 'waiting' }), response: { status: 200 } })
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByText(/waits on the waiting list/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Block' })).not.toBeInTheDocument()
  })

  it("tells a refusal of the block in the page's language", async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersManage]))
    stubApi({ [`PUT /api/admin/users/${OTHER}/block`]: () => refusal('user_is_admin', 409) })
    renderIn('en', await UserPage({ params: params() }))

    press('Block')
    press('Block bob@example.com now')
    expect(await screen.findByRole('alert')).toHaveTextContent('holds a role of the admin area')
  })

  it('raises limits: a field left empty is none, a number is sent, and a word is refused before anything is sent', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    mockGet.mockResolvedValue({ data: detail({}, { ...NONE, topicsPerBot: 6 }), response: { status: 200 } })
    const raised = {
      usage: { ...usage, limits: { ...usage.limits, bots: 5, topicsPerBot: 6 } },
      override: { ...NONE, bots: 5, topicsPerBot: 6 }
    }
    const asked = stubApi({ [`PUT /api/admin/users/${OTHER}/limits`]: () => json(raised) })
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByLabelText('Topics in a bot')).toHaveValue('6')
    expect(screen.getAllByText('The limit now: 2')).toHaveLength(2)

    fireEvent.change(screen.getByLabelText('Number of bots'), { target: { value: 'many' } })
    press('Save the limits')
    expect(await screen.findByText(/Enter a whole number from 0 to 1,000,000/)).toBeInTheDocument()
    expect(writes(asked)).toEqual([])

    fireEvent.change(screen.getByLabelText('Number of bots'), { target: { value: ' 5 ' } })
    press('Save the limits')
    await screen.findByText('The limits are saved.')
    expect(writes(asked)[0]).toMatchObject({ method: 'PUT', body: { ...NONE, bots: 5, topicsPerBot: 6 } })
    expect(screen.getByText('The limit now: 5')).toBeInTheDocument()
  })
})

describe('the presets of limits on the page of a user', () => {
  it('apply one, and the fields of the limits start again from what it set', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    const PRESET = '00000000-0000-4000-8000-0000000000c1'
    const applied = {
      usage: { ...usage, limits: { ...usage.limits, bots: 7 } },
      override: { ...NONE, bots: 7 }
    }
    stubApi({
      'GET /api/admin/limit-presets': () =>
        json({
          presets: [{ id: PRESET, name: 'Pilot', limits: { ...NONE, bots: 7 }, updatedAt: '2026-12-22T10:00:00.000Z' }]
        }),
      [`POST /api/admin/users/${OTHER}/limits/apply-preset`]: () => json(applied)
    })
    renderIn('en', await UserPage({ params: params() }))
    expect(screen.getByLabelText('Number of bots')).toHaveValue('')

    fireEvent.click(await screen.findByRole('button', { name: 'Apply Pilot to this user' }))
    press('Confirm applying Pilot')
    await screen.findByText('Pilot is applied. The user is told.')
    expect(screen.getByText('The limit now: 7')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Number of bots')[0]).toHaveValue('7')
  })
})

describe('the unlimited limits of a user', () => {
  it('are set by a box beside the field, shown on the page, and taken back by clearing the box', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    const unlimited = {
      usage: { ...usage, runsLeft: 'unlimited' as const, limits: { ...usage.limits, bots: 'unlimited' as const } },
      override: { ...NONE, bots: 'unlimited' as const }
    }
    mockGet.mockResolvedValue({
      data: { ...detail({}, unlimited.override), limits: unlimited },
      response: { status: 200 }
    })
    const asked = stubApi({ [`PUT /api/admin/users/${OTHER}/limits`]: () => json(unlimited) })
    renderIn('en', await UserPage({ params: params() }))
    // Raised to unlimited already: the box is ticked and the field is not for typing
    expect(screen.getByRole('checkbox', { name: 'Number of bots: unlimited' })).toBeChecked()
    expect(screen.getByLabelText('Number of bots')).toBeDisabled()
    expect(screen.getByText('The limit now: unlimited')).toBeInTheDocument()
    expect(screen.getByText('Bots: 1, unlimited')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Runs in 24 hours: unlimited' }))
    press('Save the limits')
    await screen.findByText('The limits are saved.')
    expect(writes(asked)[0]).toMatchObject({
      method: 'PUT',
      body: { ...NONE, bots: 'unlimited', runsPer24Hours: 'unlimited' }
    })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Number of bots: unlimited' }))
    expect(screen.getByLabelText('Number of bots')).toBeEnabled()
  })
})

describe('the longest sentence of a user (I-227)', () => {
  it('is raised by a number from 3 to 4000, and has no box of unlimited', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    mockGet.mockResolvedValue({ data: detail(), response: { status: 200 } })
    const raised = {
      usage: { ...usage, limits: { ...usage.limits, sentenceLength: 3000 } },
      override: { ...NONE, sentenceLength: 3000 }
    }
    const asked = stubApi({ [`PUT /api/admin/users/${OTHER}/limits`]: () => json(raised) })
    renderIn('en', await UserPage({ params: params() }))
    const field = screen.getByLabelText('Longest sentence of a bot, characters')

    expect(screen.getByText('The limit now: 500')).toBeInTheDocument()
    expect(screen.getByText('Longest sentence for a bot, in characters: 500')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Longest sentence of a bot, characters: unlimited/ })).toBeNull()
    expect(screen.getAllByRole('checkbox')).toHaveLength(6)

    for (const bad of ['2', '4001', '12.5', 'many']) {
      fireEvent.change(field, { target: { value: bad } })
      press('Save the limits')
      expect(await screen.findByText('Enter a whole number from 3 to 4000, or leave it empty.')).toBeInTheDocument()
    }
    expect(writes(asked)).toEqual([])

    fireEvent.change(field, { target: { value: '3000' } })
    press('Save the limits')
    await screen.findByText('The limits are saved.')
    expect(writes(asked)[0]).toMatchObject({ method: 'PUT', body: { ...NONE, sentenceLength: 3000 } })
    expect(screen.getByText('The limit now: 3000')).toBeInTheDocument()
  })
})

describe("a user's test mode", () => {
  it('is closed and opened again by an admin with users.limits', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    mockGet.mockResolvedValue({ data: detail(), response: { status: 200 } })
    let closed = false
    const asked = stubApi({
      [`PUT /api/admin/users/${OTHER}/test-mode`]: () => {
        closed = !closed
        return json({ ...detail(), testMode: { closed } })
      }
    })
    renderIn('en', await UserPage({ params: params() }))

    press('Close the test mode')
    expect(await screen.findByText('Closed to this user.')).toBeInTheDocument()
    press('Open the test mode')
    expect(await screen.findByText('Open to this user.')).toBeInTheDocument()
    expect(writes(asked).map(({ body }) => body)).toEqual([{ closed: true }, { closed: false }])
  })

  it('is only shown to an admin without users.limits', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    mockGet.mockResolvedValue({ data: detail(), response: { status: 200 } })
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByText('Open to this user.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close the test mode' })).not.toBeInTheDocument()
  })
})

describe("a user's keys (task 13.21)", () => {
  it('are put on the service’s and back by an admin with users.limits, with the hint of the countries shown and no bar', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    mockGet.mockResolvedValue({
      data: { ...detail(), serviceKeys: { on: false, regionHint: true } },
      response: { status: 200 }
    })
    let on = false
    const asked = stubApi({
      [`PUT /api/admin/users/${OTHER}/service-keys`]: () => {
        on = !on
        return json({ ...detail(), serviceKeys: { on, regionHint: true } })
      }
    })
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByText(/Gemini’s terms allow only a paid key there/)).toBeInTheDocument()
    press('Put the bots on the service’s keys')
    expect(await screen.findByText(/The bots work on the service’s keys\./)).toBeInTheDocument()
    press('Put the bots on the user’s own keys')
    expect(await screen.findByText(/The bots work on the user’s own keys/)).toBeInTheDocument()
    expect(writes(asked).map(({ body }) => body)).toEqual([{ on: true }, { on: false }])
  })

  it('are only shown to an admin without users.limits, and no hint is shown where the countries do not point', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    mockGet.mockResolvedValue({ data: detail(), response: { status: 200 } })
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByText(/The bots work on the user’s own keys/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Put the bots on the service’s keys' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Gemini’s terms allow only a paid key there/)).not.toBeInTheDocument()
  })
})

describe('the edges of the pages of the users', () => {
  it('lists a user with no email by their id, tells a failed search and a failed next page', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    mockPost.mockResolvedValue({
      data: {
        users: [user(ID, null as unknown as string, { email: null })],
        next: { createdAt: '2026-12-17T10:00:00.000Z', id: ID }
      },
      response: { status: 200 }
    })
    stubApi({})
    renderIn('en', await UsersPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByRole('rowheader', { name: 'No email yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: `Open ${ID}` })).toBeInTheDocument()

    press('Show more')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    press('Search')
    await waitFor(() => {
      expect(screen.getAllByRole('alert')).toHaveLength(2)
    })
  })

  it('shows a user with no name, no bot and no email, and tells a failed unblock', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersManage]))
    const blocked = detail({ access: 'blocked', email: null })
    mockGet.mockResolvedValue({ data: { ...blocked, bots: [] }, response: { status: 200 } })
    stubApi({ [`DELETE /api/admin/users/${OTHER}/block`]: () => refusal('not_found', 404) })
    renderIn('en', await UserPage({ params: params() }))

    expect(screen.getByRole('heading', { name: OTHER })).toBeInTheDocument()
    expect(screen.getByText('No bots.')).toBeInTheDocument()
    press('Unblock')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('tells a failed save of the limits, and a user whose page has the limits of a plan only', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.UsersLimits]))
    stubApi({ [`PUT /api/admin/users/${OTHER}/limits`]: () => refusal('not_found', 404) })
    renderIn('uk', await UserPage({ params: params() }))

    press('Зберегти ліміти')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('Ліміти збережено.')).not.toBeInTheDocument()
  })
})
