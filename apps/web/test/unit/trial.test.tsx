import { API_ERROR_CODE, type AdminTrial, type MyTrial, type Plans, TRIAL_STATE } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import PlansRoute from '../../src/app/[locale]/(site)/plans/page'
import { TrialPanel } from '../../src/components/admin/trial-panel'
import { PlansPage } from '../../src/components/plans/plans-page'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { json, refusal, stubApi } from './api-stub'
import { readMyTrial } from '../../src/lib/billing/read-trial'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/plans', useRouter: () => mockRouter }))
jest.mock('next-intl/server', () => ({ getTranslations: () => Promise.resolve((key: string) => key) }))
jest.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: () => ({ value: 'secret' }) }) }))

const PLANS: Plans = { plans: [] }
const trial = (state: MyTrial['state'], endsAt: string | null = null): MyTrial => ({ state, days: 7, endsAt })

beforeEach(() => {
  mockRouter.refresh.mockClear()
})

describe('the trial on the plans page (task 17.4)', () => {
  it('tells a visitor what the trial is, and a person whom buying is closed for that it comes with the opening', () => {
    const { unmount } = renderIn('en', <PlansPage plans={PLANS} />)
    expect(screen.getByTestId('trial-visitor')).toHaveTextContent('try Pro once, with no card')
    unmount()

    renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Closed)} />)

    expect(screen.getByTestId('trial-closed')).toHaveTextContent(
      'A trial of Pro for 7 days, with no card, comes with the opening of buying.'
    )
    expect(screen.queryByRole('button', { name: 'Start the trial' })).not.toBeInTheDocument()
  })

  it('starts the trial by a press where buying is open, and asks the page to read again', async () => {
    const asked = stubApi({
      'POST /api/billing/trial': () => json(trial(TRIAL_STATE.Running, '2027-01-17T12:00:00.000Z'))
    })
    renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Available)} />)

    expect(screen.getByRole('heading', { name: 'Try Pro for 7 days' })).toBeInTheDocument()
    expect(screen.getByTestId('trial-limits')).toHaveTextContent(
      'held to the limits of the Free plan, also if it is over them today'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start the trial' }))

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    })
    expect(asked.map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /api/billing/trial'])
  })

  it('says what the API refused with: the trial had, or buying closed meanwhile', async () => {
    stubApi({ 'POST /api/billing/trial': () => refusal(API_ERROR_CODE.TrialUsed, 409) })
    renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Available)} />)

    fireEvent.click(screen.getByRole('button', { name: 'Start the trial' }))

    expect(await screen.findByText('This account had its trial already.')).toBeInTheDocument()
    expect(mockRouter.refresh).not.toHaveBeenCalled()
  })

  it('says until when a running trial lasts in the time zone of the account, that one was had, and nothing for Pro held', () => {
    const { unmount } = renderIn(
      'en',
      <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Running, '2027-01-17T12:00:00.000Z')} timeZone="Europe/Kyiv" />
    )
    expect(screen.getByTestId('trial-running')).toHaveTextContent('runs until Jan 17, 2027, 2:00 PM GMT+2')
    unmount()

    const used = renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Used)} />)
    expect(screen.getByTestId('trial-used')).toHaveTextContent('an account has one')
    used.unmount()

    renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Covered)} />)
    expect(screen.queryByTestId(/^trial-/)).not.toBeInTheDocument()
  })

  it('is asked of the API for a signed-in person by the route, with the time zone of their account', async () => {
    stubApi({
      'GET /api/plans': () => json(PLANS),
      'GET /api/account': () => json({ timeZone: 'Europe/Kyiv' }),
      'GET /api/billing/trial': () => json(trial(TRIAL_STATE.Running, '2027-01-17T12:00:00.000Z'))
    })

    renderIn('en', await PlansRoute({ searchParams: Promise.resolve({}) }))

    expect(screen.getByTestId('trial-running')).toHaveTextContent('GMT+2')
  })

  it('shows nothing of a running trial that has no end, and keeps the button off while it starts', async () => {
    const { unmount } = renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Running)} />)
    expect(screen.queryByTestId('trial-running')).not.toBeInTheDocument()
    unmount()

    let answer: (response: Response) => void = () => undefined
    stubApi({ 'POST /api/billing/trial': () => new Promise<Response>((resolve) => (answer = resolve)) })
    renderIn('en', <PlansPage plans={PLANS} trial={trial(TRIAL_STATE.Available)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start the trial' }))

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeDisabled()
    })
    answer(json(trial(TRIAL_STATE.Running, '2027-01-17T12:00:00.000Z')))
    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalled()
    })
  })

  it('is read of the API for the person, and an API that does not answer is an error and no guess', async () => {
    stubApi({ 'GET /api/billing/trial': () => json(trial(TRIAL_STATE.Available)) })
    expect(await readMyTrial()).toEqual(trial(TRIAL_STATE.Available))

    stubApi({ 'GET /api/billing/trial': () => json({}, 500) })
    await expect(readMyTrial()).rejects.toThrow('500')
  })

  it('is said in every language, with no word left as a key', () => {
    for (const locale of LOCALES) {
      const { trial: words } = messages[locale].Plans
      expect(Object.keys(words).sort()).toEqual(Object.keys(messages.en.Plans.trial).sort())
      for (const text of Object.values(words)) expect(text).not.toMatch(/^Plans\./)
    }
  })
})

describe('the length of the trial in the admin area (task 17.4)', () => {
  const SETTING: AdminTrial = { days: 7, changedAt: null, changedBy: null }

  it('shows the length and that nobody set it, and saves a new one', async () => {
    const asked = stubApi({
      'PUT /api/admin/billing/trial': () =>
        json({ days: 14, changedAt: '2027-01-10T12:00:00.000Z', changedBy: { id: 'a', email: 'root@example.com' } })
    })
    renderIn('en', <TrialPanel initial={SETTING} timeZone="UTC" />)
    expect(screen.getByTestId('trial-changed')).toHaveTextContent('Not set yet: a trial lasts 7 days.')

    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(screen.getByTestId('trial-changed')).toHaveTextContent('A trial lasts 14 days. Set by root@example.com')
    })
    expect(asked[0]).toMatchObject({ method: 'PUT', path: '/api/admin/billing/trial', body: { days: 14 } })
  })

  it('shows who set the length and when, and says so of an admin who has no email', () => {
    const { unmount } = renderIn(
      'en',
      <TrialPanel
        initial={{ days: 3, changedAt: '2027-01-10T12:00:00.000Z', changedBy: { id: 'a', email: null } }}
        timeZone="UTC"
      />
    )
    expect(screen.getByTestId('trial-changed')).toHaveTextContent('A trial lasts 3 days. Set by someone')
    unmount()

    renderIn(
      'en',
      <TrialPanel
        initial={{ days: 3, changedAt: '2027-01-10T12:00:00.000Z', changedBy: { id: 'a', email: 'root@example.com' } }}
        timeZone="UTC"
      />
    )
    expect(screen.getByTestId('trial-changed')).toHaveTextContent('Set by root@example.com')
  })

  it('says what the API refused with when the length is not saved', async () => {
    stubApi({ 'PUT /api/admin/billing/trial': () => refusal(API_ERROR_CODE.PermissionMissing, 403) })
    renderIn('en', <TrialPanel initial={SETTING} timeZone="UTC" />)

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByTestId('trial-changed')).toHaveTextContent('Not set yet')
  })

  it.each(['0', '91', '', '2.5'])('sends nothing for %j days, and says what the length may be', (days) => {
    const asked = stubApi({})
    renderIn('en', <TrialPanel initial={SETTING} timeZone="UTC" />)

    fireEvent.change(screen.getByLabelText('Days'), { target: { value: days } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent('A whole number of days from 1 to 90.')
    expect(asked).toEqual([])
  })
})
