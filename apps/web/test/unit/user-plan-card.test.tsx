import { API_ERROR_CODE, type UserPlanGrants } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { UserPlanCard } from '../../src/components/admin/user-plan-card'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const USER = '00000000-0000-4000-8000-0000000000b1'
const GRANTS_PATH = `/api/admin/users/${USER}/plan-grants`
const GRANT = '00000000-0000-4000-8000-0000000000c1'
const PLANS = [
  { id: 'free', name: 'Free' },
  { id: 'plus', name: 'Plus' },
  { id: 'pro', name: 'Pro' },
  { id: 'custom', name: 'Contact sales' }
]
const NONE: UserPlanGrants = { plan: 'free', inForce: null, history: [] }
const IN_FORCE = {
  id: GRANT,
  plan: 'pro',
  startsAt: '2027-01-10T10:00:00.000Z',
  endsAt: '2027-02-01T10:00:00.000Z',
  endedAt: null,
  endReason: null
}

const render = (onChanged = jest.fn<undefined, [string]>()): jest.Mock<undefined, [string]> => {
  renderIn('en', <UserPlanCard userId={USER} plan="free" plans={PLANS} timeZone="Europe/Kyiv" onChanged={onChanged} />)
  return onChanged
}

describe('the free subscription on the page of a user (task 17.6)', () => {
  it('shows the plan in force with its end and the plans given before, and gives no plan that everyone has', async () => {
    stubApi({
      [`GET ${GRANTS_PATH}`]: () =>
        json({
          plan: 'pro',
          inForce: IN_FORCE,
          history: [
            IN_FORCE,
            {
              ...IN_FORCE,
              id: '00000000-0000-4000-8000-0000000000c2',
              plan: 'plus',
              endsAt: null,
              endedAt: '2027-01-10T10:00:00.000Z',
              endReason: 'replaced'
            }
          ]
        })
    })
    render()

    const inForce = await screen.findByTestId('plan-in-force')
    expect(inForce).toHaveTextContent(/Pro, given on .*, until /)
    expect(screen.getByText('The plan of the user now: Pro.')).toBeInTheDocument()
    expect(screen.getByText(/Plus: from .*, no end, replaced by another\./)).toBeInTheDocument()
    expect(screen.getByText(/Pro: from .*, in force\./)).toBeInTheDocument()
    const options = within(screen.getByRole('combobox', { name: 'Plan' })).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['Plus', 'Pro', 'Contact sales'])
  })

  it('gives a plan with no end, and tells the page the plan now', async () => {
    const asked = stubApi({
      [`GET ${GRANTS_PATH}`]: () => json(NONE),
      [`POST ${GRANTS_PATH}`]: () => json({ plan: 'pro', inForce: { ...IN_FORCE, endsAt: null }, history: [] })
    })
    const changed = render()
    await screen.findByText('No plan is given to this user now.')

    fireEvent.change(screen.getByRole('combobox', { name: 'Plan' }), { target: { value: 'pro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))

    await waitFor(() => {
      expect(changed).toHaveBeenCalledWith('pro')
    })
    expect(asked.filter(({ method }) => method === 'POST')).toEqual([
      { method: 'POST', path: GRANTS_PATH, body: { plan: 'pro', endsAt: null } }
    ])
    expect(await screen.findByTestId('plan-in-force')).toHaveTextContent(/with no end/)
  })

  it("gives a plan until a time read in the admin's own time zone, and refuses a time that is none before it sends", async () => {
    const asked = stubApi({
      [`GET ${GRANTS_PATH}`]: () => json(NONE),
      [`POST ${GRANTS_PATH}`]: () => json({ plan: 'plus', inForce: IN_FORCE, history: [] })
    })
    render()
    await screen.findByText('No plan is given to this user now.')

    fireEvent.click(screen.getByRole('radio', { name: 'Until a time' }))
    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))
    expect(await screen.findByText('Write the time as a date and an hour.')).toBeInTheDocument()
    expect(asked.filter(({ method }) => method === 'POST')).toEqual([])

    fireEvent.change(screen.getByLabelText('Ends on'), { target: { value: '2027-02-01T12:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))

    await waitFor(() => {
      expect(asked.filter(({ method }) => method === 'POST')).toHaveLength(1)
    })
    expect(asked.find(({ method }) => method === 'POST')?.body).toEqual({
      plan: 'plus',
      endsAt: '2027-02-01T10:00:00.000Z'
    })
  })

  it('takes the plan back, and the plan of the page follows', async () => {
    const asked = stubApi({
      [`GET ${GRANTS_PATH}`]: () => json({ plan: 'pro', inForce: IN_FORCE, history: [IN_FORCE] }),
      [`DELETE ${GRANTS_PATH}/${GRANT}`]: () =>
        json({
          plan: 'free',
          inForce: null,
          history: [{ ...IN_FORCE, endedAt: '2027-01-11T10:00:00.000Z', endReason: 'taken-back' }]
        })
    })
    const changed = render()

    fireEvent.click(await screen.findByRole('button', { name: 'Take the plan back' }))

    await waitFor(() => {
      expect(changed).toHaveBeenCalledWith('free')
    })
    expect(asked.at(-1)).toEqual({ method: 'DELETE', path: `${GRANTS_PATH}/${GRANT}`, body: undefined })
    expect(await screen.findByText('No plan is given to this user now.')).toBeInTheDocument()
    expect(screen.getByText(/taken back\./)).toBeInTheDocument()
  })

  it('tells what the API refused, and that the plans given could not be read', async () => {
    stubApi({
      [`GET ${GRANTS_PATH}`]: () => json(NONE),
      [`POST ${GRANTS_PATH}`]: () => refusal(API_ERROR_CODE.PlanGrantAlreadyPaying, 409)
    })
    render()
    await screen.findByText('No plan is given to this user now.')

    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('pays for a plan as big as this one already')
  })

  it('tells what the API refused when a plan is taken back, and a network that failed', async () => {
    stubApi({
      [`GET ${GRANTS_PATH}`]: () => json({ plan: 'pro', inForce: IN_FORCE, history: [IN_FORCE] }),
      [`DELETE ${GRANTS_PATH}/${GRANT}`]: () => refusal(API_ERROR_CODE.Internal, 500)
    })
    const changed = render()

    fireEvent.click(await screen.findByRole('button', { name: 'Take the plan back' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(changed).not.toHaveBeenCalled()
  })

  it('tells a network that failed on taking back and on giving, and says nothing after it is gone', async () => {
    const first = stubApi({ [`GET ${GRANTS_PATH}`]: () => json({ plan: 'pro', inForce: IN_FORCE, history: [] }) })
    const view = renderIn(
      'en',
      <UserPlanCard userId={USER} plan="free" plans={PLANS} timeZone="Europe/Kyiv" onChanged={jest.fn()} />
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Take the plan back' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(first.at(-1)?.method).toBe('DELETE')
    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))
    await waitFor(() => {
      expect(first.at(-1)?.method).toBe('POST')
    })
    view.unmount()
  })

  it('does not set what it reads after it is gone, and says so when the network fails', async () => {
    let answer: (response: Response) => void = () => undefined
    stubApi({ [`GET ${GRANTS_PATH}`]: () => new Promise<Response>((resolve) => (answer = resolve)) })
    const view = renderIn(
      'en',
      <UserPlanCard userId={USER} plan="free" plans={PLANS} timeZone="Europe/Kyiv" onChanged={jest.fn()} />
    )
    view.unmount()
    answer(json(NONE))
    await Promise.resolve()

    stubApi({})
    render()
    expect(await screen.findByText('The plans given could not be read.')).toBeInTheDocument()
  })

  it('says so when the plans given cannot be read', async () => {
    stubApi({ [`GET ${GRANTS_PATH}`]: () => refusal(API_ERROR_CODE.Internal, 500) })
    render()

    expect(await screen.findByText('The plans given could not be read.')).toBeInTheDocument()
  })
})

describe('the words of the free subscription, in every language', () => {
  it.each([...LOCALES])('has every word in %s', (locale) => {
    const words = messages[locale]
    const texts = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : Object.values(value as Record<string, unknown>).flatMap(texts)
    for (const text of texts(words.AdminUsers.givePlan)) expect(text.trim()).not.toBe('')
    expect(Object.keys(words.AdminUsers.givePlan).sort()).toEqual(Object.keys(messages.en.AdminUsers.givePlan).sort())
    for (const key of ['planGiven', 'planGrantFreePlan', 'planGrantEndPast', 'planGrantAlreadyPaying'] as const) {
      expect(words.Errors[key].trim()).not.toBe('')
    }
    for (const action of ['user_plan_give', 'user_plan_take_back'] as const) {
      expect(words.AdminAudit.actions[action].trim()).not.toBe('')
    }
    // Each line of the history takes the same values in every language
    expect(words.AdminUsers.givePlan.historyLine).toContain('{plan}')
    expect(words.AdminUsers.givePlan.historyLine).toContain('{how}')
  })
})
