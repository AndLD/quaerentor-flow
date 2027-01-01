import type {
  Account,
  AdminBotsLibraryList,
  AdminLibraryBot,
  OwnAccess,
  Permission,
  ReviewSettings
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import BotsLibraryPage from '../../src/app/[locale]/admin/bots-library/page'
import { UserLibraryReviewCard } from '../../src/components/admin/user-library-review-card'
import { json, refusal, stubApi } from './api-stub'
import { publicBot, publicRuns } from './public-bot-fixture'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/bots-library/refresh-landing-bots', () => ({
  refreshLandingBots: () => Promise.resolve(true)
}))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      POST: (path: string, init: unknown) => mockPost(path, init),
      GET: (path: string) => mockGet(path)
    })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/bots-library',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const admin = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const ROLE = '00000000-0000-4000-8000-000000000001'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const USER = '00000000-0000-4000-8000-0000000000a1'
const VIP = { id: '00000000-0000-4000-8000-0000000000c1', title: 'VIP', colour: 'amber' } as const
const TRIAL = { id: '00000000-0000-4000-8000-0000000000c2', title: 'Trial', colour: 'blue' } as const
const SNAPSHOT = '00000000-0000-4000-8000-0000000000e1'
const RULE = '00000000-0000-4000-8000-0000000000d1'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ROLE, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const settings = (rest: Partial<ReviewSettings> = {}): ReviewSettings => ({
  unpaid: false,
  unpaidUpdates: false,
  paid: false,
  paidUpdates: false,
  rules: [],
  availableTags: [VIP, TRIAL],
  updatedAt: null,
  ...rest
})
const waiting = (rest: Partial<AdminLibraryBot> = {}): AdminLibraryBot => ({
  botId: BOT,
  name: 'Kyiv weather',
  owner: { id: USER, email: 'ann@example.com', name: 'Ann' },
  anonymous: false,
  tags: [],
  state: 'hidden',
  hiddenBy: 'review',
  publishedAt: '2026-12-20T10:00:00.000Z',
  blockedAt: null,
  blockedReason: null,
  promotedOrder: null,
  landing: [],
  likes: 0,
  copies: 0,
  copiers: 0,
  channelPresses: 0,
  snapshotId: SNAPSHOT,
  review: {
    state: 'waiting',
    reason: null,
    basis: 'unpaid',
    ruleTags: null,
    askedAt: '2026-12-20T10:00:00.000Z',
    decidedAt: null,
    changedSinceApproval: false,
    waitingAt: '2026-12-20T10:00:00.000Z',
    differences: []
  },
  ...rest
})
const list = (bots: AdminLibraryBot[]): AdminBotsLibraryList => ({
  bots,
  statistics: {
    public: 0,
    blocked: 0,
    hidden: 1,
    promoted: 0,
    landing: 0,
    waiting: 1,
    changed: 0,
    likes: 0,
    copies: 0,
    copiers: 0,
    channelPresses: 0
  },
  total: bots.length,
  page: 1,
  pages: 1
})
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const manager = [PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage]

function readsAre(read: AdminBotsLibraryList, review: ReviewSettings = settings()): void {
  mockPost.mockResolvedValue({ data: read, response: { status: 200 } })
  mockGet.mockImplementation((path) =>
    Promise.resolve({
      data:
        path === '/admin/bots-library/landing'
          ? {
              settings: { shown: 6, reserve: 0 },
              lists: ['uk', 'en', 'ru', 'fr', 'de', 'pl'].map((language) => ({ language, version: 0, bots: [] }))
            }
          : review,
      response: { status: 200 }
    })
  )
}

beforeEach(() => {
  mockPost.mockReset()
  mockGet.mockReset()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access(manager))
  readsAre(list([]))
})

async function open(routes: Parameters<typeof stubApi>[0]): Promise<ReturnType<typeof stubApi>> {
  const asked = stubApi(routes)
  renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))
  return asked
}

describe('the review before the bots library on the admin page (task 25.10)', () => {
  it('is off for everyone while nothing is set, and says so', async () => {
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    const card = within(screen.getByRole('region', { name: 'Review before a bot is in the library' }))
    expect(card.getByText(/Off by default/)).toBeInTheDocument()
    // Each value has two checkboxes: the first publishing, and the updates (I-199)
    for (const group of ['review-unpaid', 'review-paid']) {
      const value = within(card.getByTestId(group))
      expect(value.getByRole('checkbox', { name: 'Review the first publishing' })).not.toBeChecked()
      expect(value.getByRole('checkbox', { name: 'Review the updates' })).not.toBeChecked()
    }
    expect(card.getByText('No rule: the two values above decide for everyone.')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Save the review' })).toBeDisabled()
  })

  it('says beside the switches that the updates a bot makes by itself are public without a review, and a bot can be blocked (I-211)', async () => {
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    const card = within(screen.getByRole('region', { name: 'Review before a bot is in the library' }))
    expect(card.getByTestId('review-automatic')).toHaveTextContent('are public without a review, whatever is set here')
    expect(card.getByTestId('review-automatic')).toHaveTextContent('A bot can still be blocked.')
  })

  it('saves the two values and the rules in the order the admin gave, and shows what the API kept', async () => {
    const saved = settings({
      unpaid: true,
      rules: [
        { id: RULE, tags: [VIP], review: false, reviewUpdates: false },
        { id: '00000000-0000-4000-8000-0000000000d2', tags: [VIP, TRIAL], review: true, reviewUpdates: false }
      ]
    })
    const asked = await open({ 'PUT /api/admin/bots-library/review-settings': () => json(saved) })

    const unpaid = within(screen.getByTestId('review-unpaid'))
    fireEvent.click(unpaid.getByRole('checkbox', { name: 'Review the first publishing' }))
    press('Add a rule')
    expect(screen.getByRole('alert')).toHaveTextContent('A rule needs at least one tag.')
    expect(screen.getByRole('button', { name: 'Save the review' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Put the tag VIP in the rule' }))
    // A new rule reviews the first publishing and not the updates; this one frees both
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Rule 1 holds for the users who have all its tags' })).getByRole(
        'checkbox',
        { name: 'Review the first publishing' }
      )
    )
    press('Add a rule')
    fireEvent.click(within(screen.getByRole('group', { name: 'Tags of rule 2' })).getByRole('button', { name: /VIP/ }))
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Tags of rule 2' })).getByRole('button', { name: /Trial/ })
    )
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Rule 2 holds for the users who have all its tags' })).getByRole(
        'checkbox',
        { name: 'Review the updates' }
      )
    )
    fireEvent.click(unpaid.getByRole('checkbox', { name: 'Review the updates' }))
    press('Save the review')

    expect(await screen.findByText('The review is saved.')).toBeInTheDocument()
    expect(asked).toHaveLength(1)
    expect(asked[0]?.body).toEqual({
      basedOn: null,
      unpaid: true,
      unpaidUpdates: true,
      paid: false,
      paidUpdates: false,
      rules: [
        { tagIds: [VIP.id], review: false, reviewUpdates: false },
        { tagIds: [VIP.id, TRIAL.id], review: true, reviewUpdates: true }
      ]
    })
    // The page now holds what the API answered, with the ids of the rules
    expect(screen.getByRole('button', { name: 'Save the review' })).toBeDisabled()
    expect(screen.getByRole('list', { name: 'Rules by tags' }).children).toHaveLength(2)
  })

  it('saves the two checkboxes of the value for the users with a paid plan, apart from those of the others (I-199)', async () => {
    const asked = await open({ 'PUT /api/admin/bots-library/review-settings': () => json(settings({ paid: true })) })

    const paid = within(screen.getByTestId('review-paid'))
    fireEvent.click(paid.getByRole('checkbox', { name: 'Review the first publishing' }))
    fireEvent.click(paid.getByRole('checkbox', { name: 'Review the updates' }))
    press('Save the review')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({
      basedOn: null,
      unpaid: false,
      unpaidUpdates: false,
      paid: true,
      paidUpdates: true,
      rules: []
    })
  })

  it('moves a rule above another and removes one, and sends the order that is shown', async () => {
    readsAre(
      list([]),
      settings({
        rules: [
          { id: RULE, tags: [VIP], review: false, reviewUpdates: false },
          { id: '00000000-0000-4000-8000-0000000000d2', tags: [TRIAL], review: true, reviewUpdates: false }
        ]
      })
    )
    const asked = await open({ 'PUT /api/admin/bots-library/review-settings': () => json(settings()) })

    expect(screen.getByRole('button', { name: 'Move rule 1 up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move rule 2 down' })).toBeDisabled()
    press('Move rule 2 up')
    press('Save the review')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({
      basedOn: null,
      unpaid: false,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: [
        { id: '00000000-0000-4000-8000-0000000000d2', tagIds: [TRIAL.id], review: true, reviewUpdates: false },
        { id: RULE, tagIds: [VIP.id], review: false, reviewUpdates: false }
      ]
    })
  })

  it('removes a rule, which is then left out of what is saved', async () => {
    readsAre(list([]), settings({ rules: [{ id: RULE, tags: [VIP], review: true, reviewUpdates: false }] }))
    const asked = await open({ 'PUT /api/admin/bots-library/review-settings': () => json(settings()) })

    press('Remove rule 1')
    expect(screen.getByText('No rule: the two values above decide for everyone.')).toBeInTheDocument()
    press('Save the review')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({
      basedOn: null,
      unpaid: false,
      unpaidUpdates: false,
      paid: false,
      paidUpdates: false,
      rules: []
    })
  })

  it('tells that a tag was deleted meanwhile, and keeps the page as the admin left it', async () => {
    await open({ 'PUT /api/admin/bots-library/review-settings': () => refusal('review_rule_tag_missing', 409) })

    const paid = within(screen.getByTestId('review-paid'))
    fireEvent.click(paid.getByRole('checkbox', { name: 'Review the first publishing' }))
    press('Save the review')

    expect(await screen.findByText(/A tag of a rule was deleted meanwhile/)).toBeInTheDocument()
    expect(paid.getByRole('checkbox', { name: 'Review the first publishing' })).toBeChecked()
  })

  it('is read, and not changed, by an admin who only views the page', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsLibraryView]))
    readsAre(
      list([]),
      settings({ unpaid: true, rules: [{ id: RULE, tags: [VIP], review: true, reviewUpdates: false }] })
    )
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    const unpaid = within(screen.getByTestId('review-unpaid')).getByRole('checkbox', {
      name: 'Review the first publishing'
    })
    expect(unpaid).toBeDisabled()
    expect(unpaid).toBeChecked()
    expect(screen.getByRole('button', { name: 'Put the tag Trial in the rule' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Save the review|Add a rule|Remove rule/ })).not.toBeInTheDocument()
  })

  it('is written in the three languages', async () => {
    renderIn('uk', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    expect(screen.getByRole('region', { name: 'Перевірка, перш ніж бот потрапить до бібліотеки' })).toBeInTheDocument()
    const unpaid = within(screen.getByTestId('review-unpaid'))
    expect(unpaid.getByRole('checkbox', { name: 'Перевіряти першу публікацію' })).toBeInTheDocument()
    expect(unpaid.getByRole('checkbox', { name: 'Перевіряти оновлення' })).toBeInTheDocument()
  })
})

describe('the bots that wait for a review on the admin page (task 25.10)', () => {
  it('shows which rule asked for the review, and approves a bot at once', async () => {
    readsAre(list([waiting({ review: { ...waiting().review, basis: 'tags', ruleTags: [VIP] } })]))
    const approved = waiting({
      state: 'public',
      hiddenBy: null,
      review: { ...waiting().review, state: 'approved', decidedAt: '2026-12-21T10:00:00.000Z', waitingAt: null }
    })
    const asked = await open({ [`POST /api/admin/bots-library/${BOT}/approve`]: () => json(approved) })

    const line = within(screen.getByTestId('review-line'))
    expect(line.getByText('Waits for a review')).toBeInTheDocument()
    expect(line.getByText('Asked for by a rule by tags:')).toBeInTheDocument()
    expect(line.getByText('VIP')).toBeInTheDocument()
    press('Approve')
    expect(screen.getByText(/Approve Kyiv weather\? It is public at once/)).toBeInTheDocument()
    press('Approve it now')

    expect(await screen.findByText('Approved')).toBeInTheDocument()
    expect(asked).toEqual([
      {
        method: 'POST',
        path: `/api/admin/bots-library/${BOT}/approve`,
        body: { snapshotId: SNAPSHOT, decidedAt: null }
      }
    ])
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  })

  it('shows an update that waits, and what it differs in from the public snapshot, beside the acts and the preview of what waits (I-199)', async () => {
    const update = waiting({
      state: 'public',
      hiddenBy: null,
      review: {
        ...waiting().review,
        state: 'approved',
        decidedAt: '2026-12-21T10:00:00.000Z',
        waitingAt: '2026-12-24T10:00:00.000Z',
        differences: ['tags', 'description']
      }
    })
    readsAre(list([update]))
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    const line = within(screen.getByTestId('review-update'))
    expect(line.getByRole('status')).toHaveTextContent('The user updated the bot on')
    expect(line.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'the tags',
      'the description of the profile'
    ])
    expect(screen.getByRole('button', { name: 'Approve' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeVisible()
    expect(screen.getByTestId('library-bot-preview')).toBeInTheDocument()
  })

  it('rejects a bot with a reason that must be written, and shows it', async () => {
    readsAre(list([waiting()]))
    const rejected = waiting({
      review: {
        ...waiting().review,
        state: 'rejected',
        reason: 'Not about news',
        decidedAt: '2026-12-21T10:00:00.000Z'
      }
    })
    const asked = await open({ [`POST /api/admin/bots-library/${BOT}/reject`]: () => json(rejected) })

    press('Reject')
    expect(screen.getByRole('button', { name: 'Reject it now' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Not about news' } })
    press('Reject it now')

    expect(await screen.findByText('Reason: Not about news')).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ reason: 'Not about news', snapshotId: SNAPSHOT, decidedAt: null })
    expect(screen.getByText('Rejected')).toBeInTheDocument()
  })

  it('says that an approved bot was changed since, and marks it looked at again by the same route', async () => {
    const changed = waiting({
      state: 'public',
      hiddenBy: null,
      review: { ...waiting().review, state: 'approved', changedSinceApproval: true, waitingAt: null }
    })
    readsAre(list([changed]))
    const looked = waiting({
      state: 'public',
      hiddenBy: null,
      review: { ...changed.review, changedSinceApproval: false }
    })
    const asked = await open({ [`POST /api/admin/bots-library/${BOT}/approve`]: () => json(looked) })

    expect(screen.getByText(/Its user changed it after an admin approved it/)).toBeInTheDocument()
    press('I looked again')
    press('Mark it looked at')

    await waitFor(() => {
      expect(screen.queryByText(/Its user changed it after an admin approved it/)).not.toBeInTheDocument()
    })
    expect(asked).toHaveLength(1)
    expect(asked[0]?.body).toEqual({ snapshotId: SNAPSHOT, decidedAt: null })
  })

  it('says that a bot with a place, that no review asked for, was changed since an admin looked, and marks it looked at again (I-208)', async () => {
    const changed = waiting({
      state: 'public',
      hiddenBy: null,
      promotedOrder: 1,
      review: { ...waiting().review, state: 'none', changedSinceApproval: true, waitingAt: null }
    })
    readsAre(list([changed]))
    const looked = waiting({ ...changed, review: { ...changed.review, changedSinceApproval: false } })
    const asked = await open({ [`POST /api/admin/bots-library/${BOT}/approve`]: () => json(looked) })

    expect(screen.getByText(/Its user changed it after an admin approved it, gave it a place/)).toBeInTheDocument()
    press('I looked again')
    press('Mark it looked at')

    await waitFor(() => {
      expect(screen.queryByText(/Its user changed it after an admin/)).not.toBeInTheDocument()
    })
    expect(asked).toHaveLength(1)
  })

  it('tells that a bot changed after it was read is not approved, and that the settings changed by another admin are not overwritten', async () => {
    readsAre(list([waiting()]), settings())
    await open({
      [`POST /api/admin/bots-library/${BOT}/approve`]: () => refusal('review_stale', 409),
      'PUT /api/admin/bots-library/review-settings': () => refusal('review_settings_stale', 409)
    })

    press('Approve')
    press('Approve it now')
    expect(await screen.findByText(/The bot was changed after you read it/)).toBeInTheDocument()

    fireEvent.click(
      within(screen.getByTestId('review-paid')).getByRole('checkbox', { name: 'Review the first publishing' })
    )
    press('Save the review')
    expect(await screen.findByText(/Another admin changed the review after this page read it/)).toBeInTheDocument()
  })

  it('offers no act on a bot that is not asked to wait, and none to an admin who only views', async () => {
    readsAre(list([waiting({ review: { ...waiting().review, state: 'none', basis: null, waitingAt: null } })]))
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))
    expect(screen.queryByTestId('review-acts')).not.toBeInTheDocument()
    expect(screen.queryByTestId('review-line')).not.toBeInTheDocument()
    expect(screen.queryByTestId('library-bot-preview')).not.toBeInTheDocument()
  })

  it('reads the bot as everyone would, with its last runs, once, and shows it with no action of a person', async () => {
    readsAre(list([waiting()]))
    const asked = await open({
      [`GET /api/admin/bots-library/${BOT}/preview`]: () => json(publicBot()),
      [`GET /api/admin/bots-library/${BOT}/preview/runs`]: () => json({ runs: publicRuns })
    })

    const details = screen.getByTestId('library-bot-preview')
    details.setAttribute('open', '')
    fireEvent(details, new Event('toggle'))

    expect(await within(details).findByRole('heading', { name: 'Kyiv news' })).toBeInTheDocument()
    expect(within(details).queryByRole('button')).not.toBeInTheDocument()
    expect(details.querySelector('[inert]')).toBeNull()
    // Closed and opened again, it shows what was read and asks nothing more
    details.removeAttribute('open')
    fireEvent(details, new Event('toggle'))
    details.setAttribute('open', '')
    fireEvent(details, new Event('toggle'))
    expect(asked).toHaveLength(2)
  })

  it('folds the sources of the preview after the third, as everywhere else, and opens the rest by its text (I-215, the owner’s decision)', async () => {
    readsAre(list([waiting()]))
    const bot = publicBot()
    await open({
      [`GET /api/admin/bots-library/${BOT}/preview`]: () =>
        json({
          ...bot,
          settings: {
            ...bot.settings,
            sources: Array.from({ length: 8 }, (_, n) => ({
              kind: 'feed' as const,
              address: `https://news.example/${String(n)}`,
              name: `Source ${String(n)}`,
              found: false
            }))
          }
        }),
      [`GET /api/admin/bots-library/${BOT}/preview/runs`]: () => json({ runs: publicRuns })
    })

    const details = screen.getByTestId('library-bot-preview')
    details.setAttribute('open', '')
    fireEvent(details, new Event('toggle'))

    const more = await within(details).findByTestId('public-sources-more')
    expect(more.tagName).toBe('DETAILS')
    expect(more).not.toHaveAttribute('open')
    // The list stands inside the fold "Where it searches" (I-217)
    expect(
      within(within(details).getByTestId('public-search-sources')).getByTestId('public-sources')
    ).toBeInTheDocument()
    expect(within(more).getByText('+ 5 more sources')).toBeInTheDocument()
    expect(within(more).getAllByText(/^Source \d$/)).toHaveLength(5)
    fireEvent.click(within(more).getByText('+ 5 more sources'))
    expect(more).toHaveAttribute('open')
    expect(within(details).getAllByText(/^Source \d$/)).toHaveLength(8)
  })

  it('reads the bot as everyone would only when the admin opens it, and says when it cannot', async () => {
    readsAre(list([waiting()]))
    const asked = await open({
      [`GET /api/admin/bots-library/${BOT}/preview`]: () => refusal('not_found', 404),
      [`GET /api/admin/bots-library/${BOT}/preview/runs`]: () => refusal('not_found', 404)
    })
    expect(asked).toHaveLength(0)

    const details = screen.getByTestId('library-bot-preview')
    fireEvent.click(within(details).getByText('Read the bot as everyone would'))
    details.setAttribute('open', '')
    fireEvent(details, new Event('toggle'))
    fireEvent(details, new Event('toggle'))

    expect(await screen.findByText('The bot could not be read now.')).toBeInTheDocument()
    expect(asked.map(({ path }) => path).sort()).toEqual([
      `/api/admin/bots-library/${BOT}/preview`,
      `/api/admin/bots-library/${BOT}/preview/runs`
    ])
  })
})

describe('the preview of a bot that waits, with no network (task 25.10)', () => {
  it('says it could not read the bot when the call itself fails, and asks again when it is opened again', async () => {
    readsAre(list([waiting()]))
    const asked = await open({})

    const details = screen.getByTestId('library-bot-preview')
    details.setAttribute('open', '')
    fireEvent(details, new Event('toggle'))

    expect(await screen.findByText('The bot could not be read now.')).toBeInTheDocument()
    expect(asked.length).toBeGreaterThan(0)
  })
})

describe('the review of a user on their page (task 25.10)', () => {
  const decision = (rest: Record<string, unknown> = {}): unknown => ({
    review: true,
    reviewUpdates: false,
    basis: 'unpaid',
    rule: null,
    paidPlan: false,
    tags: [],
    ...rest
  })
  const path = `GET /api/admin/users/${USER}/bots-library-review`

  it('tells which value holds for the user, by their plan, and links to the rules', async () => {
    stubApi({ [path]: () => json(decision()) })
    renderIn('en', <UserLibraryReviewCard userId={USER} />)

    expect(
      await screen.findByText(
        'The first publishing of a bot of theirs waits for an admin’s review before it is in the library.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText('By the value for the users without a paid plan; no rule by tags fits them.')
    ).toBeInTheDocument()
    expect(screen.getByText('The user has the free plan.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'The rules of the review' })).toHaveAttribute(
      'href',
      '/en/admin/bots-library'
    )
  })

  it('tells whether the updates of their bots wait, apart from the first publishing (I-199)', async () => {
    stubApi({ [path]: () => json(decision({ review: false, reviewUpdates: true })) })
    renderIn('en', <UserLibraryReviewCard userId={USER} />)

    expect(
      await screen.findByText('The first publishing of a bot of theirs is in the library as soon as they publish it.')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'The updates of their bots wait for an admin’s review; the snapshot that is public stays public.'
      )
    ).toBeInTheDocument()
  })

  it('names the rule that holds, with its tags, and the tags that the user holds', async () => {
    stubApi({
      [path]: () =>
        json(
          decision({
            review: false,
            basis: 'tags',
            rule: { id: RULE, review: false, tags: [VIP, TRIAL] },
            tags: [VIP, TRIAL]
          })
        )
    })
    renderIn('en', <UserLibraryReviewCard userId={USER} />)

    expect(
      await screen.findByText('The first publishing of a bot of theirs is in the library as soon as they publish it.')
    ).toBeInTheDocument()
    expect(screen.getByText('By the first rule that fits them: the tags VIP, Trial.')).toBeInTheDocument()
  })

  it('names the value for a paid plan, and says the rules could not be read when the API refuses', async () => {
    stubApi({ [path]: () => json(decision({ basis: 'paid', paidPlan: true, review: false })) })
    const { unmount } = renderIn('en', <UserLibraryReviewCard userId={USER} />)
    expect(
      await screen.findByText('By the value for the users with a paid plan; no rule by tags fits them.')
    ).toBeInTheDocument()
    expect(screen.getByText('The user has a paid plan.')).toBeInTheDocument()
    unmount()

    stubApi({ [path]: () => refusal('not_found', 404) })
    renderIn('en', <UserLibraryReviewCard userId={USER} />)
    expect(await screen.findByText('The rules could not be read now.')).toBeInTheDocument()
  })

  it('says it could not read the rules, without a guess, and speaks the other languages', async () => {
    stubApi({})
    renderIn('uk', <UserLibraryReviewCard userId={USER} />)

    expect(await screen.findByText('Правила зараз не вдалося прочитати.')).toBeInTheDocument()
  })
})
