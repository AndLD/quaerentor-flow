import type { ServiceKeyResource, ServiceResources } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { ServiceResourcesSection } from '../../src/components/admin/service/service-resources'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/admin', useRouter: () => mockRouter }))

const AT = '2026-12-21T12:00:00.000Z'
const ID = '00000000-0000-4000-8000-0000000000e1'
const never = { okAt: null, badAt: null, reason: null }

const key = (over: Partial<ServiceKeyResource> = {}): ServiceKeyResource => ({
  id: ID,
  provider: 'tavily',
  label: 'one',
  cap: 100,
  period: '2026-12',
  requests: 40,
  botRequests: 0,
  inputTokens: 0,
  outputTokens: 0,
  costMicros: 0,
  left: 60,
  outFor: null,
  endsOn: null,
  check: never,
  days: [
    { day: '2026-12-20', requests: 0 },
    { day: '2026-12-21', requests: 40 }
  ],
  ...over
})

const limits = {
  perUser: 5,
  perUserADay: 3,
  serviceADay: 40,
  startedPerUserADay: 6,
  perAddressADay: 5,
  keptForNewcomers: 15,
  judgementsPerUserADay: 10,
  ideasPerUserADay: 10,
  ideasADay: 60,
  widerPerUser: 2,
  widerADay: 5,
  keptForTestsPercent: 30
}

const resources = (over: Partial<ServiceResources> = {}): ServiceResources => ({
  keys: [key()],
  bot: never,
  testDays: [{ day: '2026-12-21', runs: 0, empty: 0, refused: 0, failed: 0 }],
  funnel: [],
  limits,
  ...over
})

const show = (over: Partial<ServiceResources> = {}, manages = true): void => {
  renderIn('en', <ServiceResourcesSection resources={resources(over)} manages={manages} timeZone="UTC" />)
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('the service’s resources on the dashboard', () => {
  it('shows each key with its use, what is left, its chart and when it was last checked', () => {
    show({
      keys: [
        key({
          inputTokens: 1000,
          outputTokens: 20,
          costMicros: 250_000,
          endsOn: '2026-12-25',
          check: { okAt: AT, badAt: null, reason: null }
        })
      ],
      bot: { okAt: null, badAt: AT, reason: 'refused' }
    })

    const card = screen.getByRole('region', { name: 'tavily: one' })
    expect(card).toHaveTextContent('40 of 100 requests used, 60 left')
    expect(card).toHaveTextContent('Tokens: 1000 in, 20 out')
    expect(card).toHaveTextContent('Cost this period: $0.25')
    expect(card).toHaveTextContent('the cap ends on 2026-12-25')
    expect(card).toHaveTextContent('Passed its last check')
    expect(within(card).getByRole('img', { name: 'tavily: one: 40 requests in the last 30 days' })).toBeInTheDocument()
    expect(within(card).getByRole('progressbar')).toHaveAttribute('value', '40')
    expect(screen.getByRole('region', { name: "The service's Telegram bot" })).toHaveTextContent(
      'Failed its last check'
    )
  })

  it('shows a key that is out and a check that passed again after it failed', () => {
    show({
      keys: [
        key({
          outFor: 'withdrawn',
          requests: 100,
          left: 0,
          check: { okAt: AT, badAt: '2026-12-20T00:00:00.000Z', reason: 'unavailable' }
        })
      ]
    })

    const card = screen.getByRole('region', { name: 'tavily: one' })
    expect(card).toHaveTextContent('withdrawn by an admin')
    expect(card).toHaveTextContent('Passed its last check')
    expect(card).toHaveTextContent('did not answer')
  })

  it('says that there is no key, no test run and no sign-up, and hides the actions from an admin who may not act', () => {
    show({ keys: [] }, false)

    expect(screen.getByText(/The service has no key yet/)).toBeInTheDocument()
    expect(screen.getByText('No test run in the last 30 days.')).toBeInTheDocument()
    expect(screen.getByText('No sign-up in the last 8 weeks.')).toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows the test runs of the days that had some, and the way of the users by week with the time it took', () => {
    const step = (
      name: 'opened' | 'post-seen' | 'real-work-chosen',
      medianMinutes: number | null
    ): ServiceResources['funnel'][number]['steps'][number] => ({
      step: name,
      reached: 2,
      stopped: 1,
      medianMinutes
    })
    show({
      testDays: [
        { day: '2026-12-20', runs: 0, empty: 0, refused: 0, failed: 0 },
        { day: '2026-12-21', runs: 3, empty: 1, refused: 0, failed: 1 }
      ],
      funnel: [
        {
          week: '2026-12-14',
          signedUp: 2,
          steps: [step('opened', 5), step('post-seen', 600), step('real-work-chosen', 4320)]
        },
        { week: '2026-12-07', signedUp: 1, steps: [step('opened', null)] }
      ]
    })

    const runs = screen.getByRole('table', { name: 'Test runs by day' })
    expect(
      within(runs)
        .getAllByRole('rowheader')
        .map(({ textContent }) => textContent)
    ).toEqual(['2026-12-21'])
    // The weeks are folded at first (I-187): a press of the heading opens one
    expect(screen.queryByRole('table', { name: /^Week of/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Week of 2026-12-14 · 2 signed up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Week of 2026-12-07 · 1 signed up' }))
    const week = screen.getByRole('table', { name: 'Week of 2026-12-14: 2 signed up' })
    expect(week).toHaveTextContent('5 min')
    expect(week).toHaveTextContent('10 h')
    expect(week).toHaveTextContent('3 days')
    expect(screen.getByRole('table', { name: 'Week of 2026-12-07: 1 signed up' })).toHaveTextContent('—')
  })

  it('takes a key out of use after asking once more, and puts one that is out back', async () => {
    let answered = refusal('validation_failed', 400)
    const asked = stubApi({
      [`POST /api/admin/service/keys/${ID}/withdraw`]: () => answered,
      [`POST /api/admin/service/keys/${ID}/restore`]: () => json({ done: true })
    })
    show()

    press('Take tavily: one out of use')
    expect(asked).toHaveLength(0)
    press('Confirm taking tavily: one out of use')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    answered = json({ done: true })
    press('Confirm taking tavily: one out of use')

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalled()
    })
  })

  it('puts a key that is out back by one press', async () => {
    const asked = stubApi({ [`POST /api/admin/service/keys/${ID}/restore`]: () => json({ done: true }) })
    show({ keys: [key({ outFor: 'spent' })] })

    press('Put tavily: one back into use')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
  })

  it('saves the limits of the test mode at once, and refuses a field that is no number', async () => {
    const asked = stubApi({ 'PUT /api/admin/service/test-limits': () => json({ done: true }) })
    show()
    const form = screen.getByRole('form', { name: 'Limits of the test mode' })
    const perUser = within(form).getByLabelText('Test runs of a user in all')

    fireEvent.change(perUser, { target: { value: '' } })
    press('Save the limits')
    expect(within(form).getByText('A whole number from 0.')).toBeInTheDocument()
    expect(asked).toHaveLength(0)

    fireEvent.change(perUser, { target: { value: '8' } })
    press('Save the limits')

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(asked[0]?.body).toEqual({ ...limits, perUser: 8 })
  })
})
