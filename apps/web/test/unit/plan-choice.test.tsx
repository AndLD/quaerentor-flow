import { API_ERROR_CODE, type PlanChoice, type PlanChoiceBot } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { PlanChoiceForm } from '../../src/components/plans/plan-choice-form'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/settings/plan-choice', useRouter: () => mockRouter }))

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const G1 = '00000000-0000-4000-8000-0000000000c1'
const G2 = '00000000-0000-4000-8000-0000000000c2'

const bot = (id: string, state: PlanChoiceBot['state'], kept: boolean): PlanChoiceBot => ({
  id,
  name: id === A ? 'News' : 'Weather',
  state,
  topics: ['t1', 't2', 't3'].map((topic, at) => ({
    id: `${id}-${topic}`,
    name: `Topic ${topic}`,
    kept: kept && at < 2,
    fixedItems: at === 0 ? [{ id: `${topic}/i1`, label: 'Rates', kept: false }] : []
  })),
  guests: [G1, G2].map((userId) => ({ userId, label: `guest ${userId.slice(-2)}`, kept: kept && userId === G1 }))
})

const CHOICE: PlanChoice = {
  open: true,
  chosen: false,
  shrunkAt: '2027-01-20T12:00:00.000Z',
  limits: { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 },
  bots: [bot(A, 'active', true), bot(B, 'resting', false)]
}

beforeEach(() => {
  mockRouter.refresh.mockClear()
})

describe('the choice of what stays active (task 17.9)', () => {
  it('says there is nothing to choose for an account whose plan did not shrink', () => {
    renderIn('en', <PlanChoiceForm choice={{ ...CHOICE, open: false, bots: [] }} />)

    expect(screen.getByTestId('plan-choice-none')).toHaveTextContent('Nothing is paused by your plan.')
    expect(screen.queryByRole('button', { name: 'Save the choice' })).not.toBeInTheDocument()
  })

  it('shows what the service keeps now, with each count against its limit, and the state of each bot', () => {
    renderIn('en', <PlanChoiceForm choice={CHOICE} />)

    expect(screen.getByTestId(`plan-choice-bot-${A}`)).toHaveTextContent('Active')
    expect(screen.getByTestId(`plan-choice-bot-${B}`)).toHaveTextContent('Paused by your plan')
    expect(screen.getByRole('checkbox', { name: 'Topic t1' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Topic t3' })).not.toBeChecked()
    expect(screen.getByText(/Bots: 1 of 1/)).toBeInTheDocument()
  })

  it('does not let the user pass a limit: the place of the bot kept is taken, so the other cannot be turned on', () => {
    renderIn('en', <PlanChoiceForm choice={CHOICE} />)

    const others = screen.getAllByRole('checkbox', { name: 'Keep this bot active' })
    expect(others[0]).toBeChecked()
    expect(others[1]).toBeDisabled()
    // Two topics are the most, so the third cannot be added until one is taken away
    expect(screen.getByRole('checkbox', { name: 'Topic t3' })).toBeDisabled()
  })

  it('sends the bot, its topics, fixed items and guests as they stand, and asks the page to read again', async () => {
    const asked = stubApi({ 'PUT /api/billing/plan-choice': () => json({ ...CHOICE, chosen: true }) })
    renderIn('en', <PlanChoiceForm choice={CHOICE} />)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Topic t2' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Topic t3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save the choice' }))

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    })
    expect(asked[0]).toMatchObject({
      method: 'PUT',
      path: '/api/billing/plan-choice',
      body: {
        bots: [A],
        topics: { [A]: [`${A}-t1`, `${A}-t3`] },
        fixedItems: { [A]: [] },
        guests: { [A]: [G1] }
      }
    })
    expect(screen.getByTestId('plan-choice-saved')).toBeInTheDocument()
  })

  it('moves the place to another bot: turning one off frees it, and the new one starts with what the service would keep', async () => {
    const asked = stubApi({ 'PUT /api/billing/plan-choice': () => json(CHOICE) })
    renderIn('en', <PlanChoiceForm choice={CHOICE} />)

    const [first, second] = screen.getAllByRole('checkbox', { name: 'Keep this bot active' })
    fireEvent.click(first as HTMLElement)
    fireEvent.click(second as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: 'Save the choice' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toMatchObject({ bots: [B], topics: { [B]: [`${B}-t1`, `${B}-t2`] }, guests: { [B]: [G1] } })
  })

  it('cannot save with no bot kept, and says what the API refused with', async () => {
    stubApi({ 'PUT /api/billing/plan-choice': () => refusal(API_ERROR_CODE.PlanChoiceRefused, 422) })
    renderIn('en', <PlanChoiceForm choice={CHOICE} />)

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Keep this bot active' })[0] as HTMLElement)
    expect(screen.getByRole('button', { name: 'Save the choice' })).toBeDisabled()
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Keep this bot active' })[0] as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: 'Save the choice' }))

    expect(await screen.findByText(/more than your plan allows/)).toBeInTheDocument()
  })

  it('lets a plan with more places choose the fixed items and the guests too, counts the ones with no limit, and offers nothing for a bot the user paused', async () => {
    const more: PlanChoice = {
      ...CHOICE,
      limits: { bots: 'unlimited', topicsPerBot: 'unlimited', fixedItemsPerBot: 1, guestsPerBot: 1 },
      bots: [bot(A, 'active', true), bot(B, 'paused', false)]
    }
    const asked = stubApi({ 'PUT /api/billing/plan-choice': () => json(more) })
    renderIn('en', <PlanChoiceForm choice={more} />)

    expect(screen.getByText(/Bots: 1, no limit/)).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox', { name: 'Keep this bot active' })).toHaveLength(1)
    expect(screen.getByTestId(`plan-choice-bot-${B}`)).toHaveTextContent('Paused by you')
    // The guest kept holds the only place, so the other cannot be added until the first is taken away; the fixed item likewise
    expect(screen.getByRole('checkbox', { name: /guest c2/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /guest c1/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /guest c2/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fixed item: Rates' }))
    expect(screen.getByRole('checkbox', { name: 'Fixed item: Rates' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Save the choice' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toMatchObject({
      bots: [A],
      topics: { [A]: [`${A}-t1`, `${A}-t2`] },
      fixedItems: { [A]: [`t1/i1`] },
      guests: { [A]: [G2] }
    })
  })

  it('is said in every language, with no word left as a key', () => {
    for (const locale of LOCALES) {
      const words = messages[locale].PlanChoice
      expect(Object.keys(words).sort()).toEqual(Object.keys(messages.en.PlanChoice).sort())
      for (const text of [...Object.values(words.state), words.title, words.lead, words.saved]) {
        expect(text).not.toMatch(/^PlanChoice\./)
      }
      expect(messages[locale].Bots.pausedBy.plan).not.toBe('')
    }
  })
})
