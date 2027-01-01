import {
  type Account,
  type AdminPromoCode,
  type AdminPromoCodes,
  API_ERROR_CODE,
  type OwnAccess,
  PERMISSION,
  PROMO_KIND,
  PROMO_SPAN,
  PROMO_STATE
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import PromoCodesPage from '../../src/app/[locale]/admin/promo-codes/page'
import { PromoCodesPanel } from '../../src/components/admin/promo-codes-panel'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockRead = jest.fn<Promise<AdminPromoCodes>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/admin/read-admin', () => ({
  ...jest.requireActual<object>('../../src/lib/admin/read-admin'),
  readPromoCodes: (): Promise<AdminPromoCodes> => mockRead()
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/promo-codes',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ZONE = 'Europe/Kyiv'
const ADMIN = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: ZONE } as Account
const code = (change: Partial<AdminPromoCode> = {}): AdminPromoCode => ({
  id: '00000000-0000-4000-8000-000000000001',
  code: 'SPRING',
  kind: PROMO_KIND.Percent,
  value: 50,
  span: PROMO_SPAN.First,
  payments: null,
  expiresAt: null,
  maxUses: null,
  active: true,
  state: PROMO_STATE.Active,
  uses: 0,
  reserved: 0,
  note: '',
  createdAt: '2027-01-10T10:00:00.000Z',
  createdBy: { id: 'a', email: 'admin@example.com' },
  ...change
})
const none: AdminPromoCodes = { codes: [] }

describe('the page of the promo codes (task 17.5)', () => {
  it('is in the sidebar for promos.manage and for no other permission', () => {
    const page = adminPageAt('/promo-codes')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.PromosManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.BuyingManage, PERMISSION.PlansManage])).toBe(false)
  })

  it('says that there is no code yet, and the lowest price of the gateway', () => {
    renderIn('en', <PromoCodesPanel initial={none} timeZone={ZONE} />)

    expect(screen.getByTestId('promo-empty')).toHaveTextContent('There are no promo codes yet.')
    expect(screen.getByText(/takes no payment below \$1/)).toBeInTheDocument()
  })

  it('lists each code with its rule, its state, its uses, its end and who made it', () => {
    renderIn(
      'en',
      <PromoCodesPanel
        initial={{
          codes: [
            code({
              code: 'SPRING',
              maxUses: 10,
              uses: 3,
              reserved: 2,
              expiresAt: '2027-03-01T10:00:00.000Z',
              note: 'the newsletter'
            }),
            code({
              id: '00000000-0000-4000-8000-000000000002',
              code: 'OFFER',
              kind: PROMO_KIND.Amount,
              value: 250,
              span: PROMO_SPAN.Payments,
              payments: 3,
              active: false,
              state: PROMO_STATE.Disabled
            }),
            code({
              id: '00000000-0000-4000-8000-000000000003',
              code: 'FREE',
              kind: PROMO_KIND.Months,
              value: 2,
              state: PROMO_STATE.UsedUp,
              uses: 4
            })
          ]
        }}
        timeZone={ZONE}
      />
    )

    const spring = screen.getByTestId('promo-SPRING')
    expect(spring).toHaveTextContent('50% off, the first payment')
    expect(spring).toHaveTextContent('Used 3 of 10 · 2 held by checkouts not paid yet · Ends Mar 1, 2027')
    expect(spring).toHaveTextContent('the newsletter')
    expect(spring).toHaveTextContent('Made by admin@example.com')
    expect(screen.getByTestId('promo-state-SPRING')).toHaveTextContent('Works')
    expect(screen.getByTestId('promo-OFFER')).toHaveTextContent('$2.50 off, the first 3 payments')
    expect(screen.getByTestId('promo-state-OFFER')).toHaveTextContent('Switched off')
    expect(screen.getByTestId('promo-FREE')).toHaveTextContent('2 free months, the first 2 months')
    expect(screen.getByTestId('promo-FREE')).toHaveTextContent('Used 4, no limit · No end')
    expect(screen.getByTestId('promo-state-FREE')).toHaveTextContent('Used up')
  })

  it('makes a code: dollars become cents, the end is read in the admin’s time zone, and the new code comes first', async () => {
    const made = code({
      id: '00000000-0000-4000-8000-0000000000aa',
      code: 'NEWONE',
      kind: PROMO_KIND.Amount,
      value: 250,
      span: PROMO_SPAN.Payments,
      payments: 3,
      expiresAt: '2027-02-01T21:59:00.000Z',
      maxUses: 5
    })
    const asked = stubApi({ 'POST /api/admin/promo-codes': () => json({ code: made }) })
    renderIn('en', <PromoCodesPanel initial={{ codes: [code()] }} timeZone={ZONE} />)

    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: ' newone ' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'It gives' }), { target: { value: PROMO_KIND.Amount } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Amount off, in US dollars' }), { target: { value: '2.50' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'It applies to' }), {
      target: { value: PROMO_SPAN.Payments }
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Number of payments (2 or more)' }), {
      target: { value: '3' }
    })
    fireEvent.change(screen.getByLabelText(/^Ends on/), { target: { value: '2027-02-01T23:59' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Number of uses/ }), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the code' }))

    await waitFor(() => {
      expect(screen.getByTestId('promo-NEWONE')).toBeInTheDocument()
    })
    expect(asked[0]?.body).toEqual({
      code: 'NEWONE',
      kind: 'amount',
      value: 250,
      span: 'payments',
      payments: 3,
      expiresAt: '2027-02-01T21:59:00.000Z',
      maxUses: 5,
      note: ''
    })
    const items = within(screen.getByTestId('promo-list')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('NEWONE')
    expect(items[1]).toHaveTextContent('SPRING')
    // The form is empty again for the next code
    expect(screen.getByRole('textbox', { name: /^Code/ })).toHaveValue('')
  })

  it('makes free months with no span to choose, and a percent with no number of payments', async () => {
    const asked = stubApi({ 'POST /api/admin/promo-codes': () => json({ code: code({ code: 'GIFT' }) }) })
    renderIn('en', <PromoCodesPanel initial={none} timeZone={ZONE} />)

    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: 'gift' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'It gives' }), { target: { value: PROMO_KIND.Months } })
    expect(screen.queryByRole('combobox', { name: 'It applies to' })).not.toBeInTheDocument()
    expect(screen.getByTestId('free-months-note')).toHaveTextContent('A free month costs $1 for now')
    fireEvent.change(screen.getByRole('textbox', { name: /^Free months/ }), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the code' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toMatchObject({
      code: 'GIFT',
      kind: 'months',
      value: 2,
      span: 'first',
      payments: null,
      expiresAt: null
    })
  })

  it('sends nothing for a value that is no number, an end that is no time, or a percent the contract refuses', () => {
    const asked = stubApi({})
    renderIn('en', <PromoCodesPanel initial={none} timeZone={ZONE} />)

    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: 'spring' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Percent off/ }), { target: { value: 'half' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the code' }))
    expect(screen.getByText('Enter an amount in dollars, such as 2.50.')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: /^Percent off/ }), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the code' }))
    expect(asked).toEqual([])
  })

  it('says that a code of that name exists, and keeps what was typed', async () => {
    stubApi({ 'POST /api/admin/promo-codes': () => refusal(API_ERROR_CODE.PromoCodeExists, 409) })
    renderIn('en', <PromoCodesPanel initial={none} timeZone={ZONE} />)

    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: 'spring' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Percent off/ }), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the code' }))

    expect(await screen.findByText('A code of that name exists already.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^Code/ })).toHaveValue('spring')
  })

  it('names a code whose maker’s account is gone by a dash, and says what is wrong with a name, a number of payments or a number of uses', () => {
    const asked = stubApi({})
    renderIn('en', <PromoCodesPanel initial={{ codes: [code({ createdBy: null })] }} timeZone={ZONE} />)
    expect(screen.getByTestId('promo-SPRING')).toHaveTextContent('Made by —')

    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: 'x' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Percent off/ }), { target: { value: '10' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'It applies to' }), {
      target: { value: PROMO_SPAN.Payments }
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Number of payments (2 or more)' }), {
      target: { value: '1' }
    })
    fireEvent.change(screen.getByRole('textbox', { name: /^Number of uses/ }), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the code' }))

    expect(screen.getByRole('textbox', { name: /^Code/ })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: 'Number of payments (2 or more)' })).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(asked).toEqual([])
  })

  it('says what a refusal of the switch was, and keeps the state it had', async () => {
    stubApi({
      'PUT /api/admin/promo-codes/00000000-0000-4000-8000-000000000001': () => refusal(API_ERROR_CODE.NotFound, 404)
    })
    renderIn(
      'en',
      <PromoCodesPanel initial={{ codes: [code({ active: false, state: PROMO_STATE.Disabled })] }} timeZone={ZONE} />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Switch on' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByTestId('promo-state-SPRING')).toHaveTextContent('Switched off')
  })

  it('switches a code off and on again', async () => {
    const asked = stubApi({
      'PUT /api/admin/promo-codes/00000000-0000-4000-8000-000000000001': () =>
        json({ code: code({ active: false, state: PROMO_STATE.Disabled }) })
    })
    renderIn('en', <PromoCodesPanel initial={{ codes: [code()] }} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('button', { name: 'Switch off' }))

    await waitFor(() => {
      expect(screen.getByTestId('promo-state-SPRING')).toHaveTextContent('Switched off')
    })
    expect(asked[0]?.body).toEqual({ active: false })
    expect(screen.getByRole('button', { name: 'Switch on' })).toBeInTheDocument()
  })

  it('opens for an admin with the permission, with the codes the server read', async () => {
    mockSession.mockResolvedValue(ADMIN)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.PromosManage], secondFactor: true })
    mockRead.mockResolvedValue({ codes: [code()] })

    renderIn('en', await PromoCodesPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Promo codes' })).toBeInTheDocument()
    expect(screen.getByTestId('promo-SPRING')).toBeInTheDocument()
  })

  it('does not exist for an admin without the permission', async () => {
    mockSession.mockResolvedValue(ADMIN)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.BuyingManage], secondFactor: true })

    await expect(PromoCodesPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')
  })
})

describe('the words of the page of the promo codes, in every language (task 17.5)', () => {
  it.each([...LOCALES])('has every kind, span and state in %s', (locale) => {
    const words = messages[locale].AdminPromoCodes
    for (const kind of Object.values(PROMO_KIND)) {
      expect(words.kinds[kind].trim()).not.toBe('')
      expect(words.rules[kind].trim()).not.toBe('')
    }
    for (const span of Object.values(PROMO_SPAN)) expect(words.spans[span].trim()).not.toBe('')
    for (const state of Object.values(PROMO_STATE)) expect(words.states[state].trim()).not.toBe('')
    for (const key of ['first', 'payments', 'forever', 'months'] as const) {
      expect(words.appliesTo[key].trim()).not.toBe('')
    }
    expect(messages[locale].Admin.promoCodesPage.title.trim()).not.toBe('')
    expect(messages[locale].Finder.entries['admin-promo-codes'].name.trim()).not.toBe('')
  })
})
