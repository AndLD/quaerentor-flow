import { API_ERROR_CODE } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { browser, CheckoutButton } from '../../src/components/plans/checkout-button'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { FAILURE_TEXT } from '../../src/lib/forms/failure-text'
import { type Asked, json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

// The field of a promo code on the checkout (task 17.5).

const usd = (amountCents: number): { amountCents: number; currency: 'USD' } => ({ amountCents, currency: 'USD' })
const PRICES = { month: usd(300), year: usd(1800) } as never

const checked = (payCents: number, payments: number | null, cut = false): Response =>
  json({
    kind: 'percent',
    value: 50,
    price: { priceCents: 300, payCents, payments, cut }
  })

function open(routes: Parameters<typeof stubApi>[0]): Asked[] {
  return stubApi({ 'POST /api/billing/checkout': () => json({ url: 'https://pay.test/c/1' }), ...routes })
}

describe('the promo code on the checkout', () => {
  it('checks the code on the service’s page and tells the price that follows, before anything is paid', async () => {
    const asked = open({ 'POST /api/billing/promo-code': () => checked(150, 1) })
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: ' spring ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    expect(await screen.findByTestId('promo-price')).toHaveTextContent(
      'First payment: $1.50 instead of $3. After that, $3.'
    )
    expect(asked.find(({ path }) => path === '/api/billing/promo-code')?.body).toEqual({
      planId: 'plus',
      period: 'month',
      code: 'spring'
    })
    expect(screen.getByTestId('promo-applied')).toHaveTextContent('SPRING')
    expect(asked.some(({ path }) => path === '/api/billing/checkout')).toBe(false)
  })

  it('sends the code with the checkout, and only the code that was applied', async () => {
    const asked = open({ 'POST /api/billing/promo-code': () => checked(150, 3) })
    const goTo = jest.spyOn(browser, 'goTo').mockImplementation(() => undefined)
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'spring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(await screen.findByTestId('promo-price')).toHaveTextContent(
      'The first 3 payments cost $1.50 each instead of $3.'
    )
    // A code typed and not applied is not sent: the buyer was told no price for it
    fireEvent.click(screen.getByRole('button', { name: 'Go to payment' }))

    await waitFor(() => {
      expect(goTo).toHaveBeenCalledWith('https://pay.test/c/1')
    })
    expect(asked.find(({ path }) => path === '/api/billing/checkout')?.body).toEqual({
      planId: 'plus',
      period: 'month',
      promoCode: 'spring'
    })
  })

  it('says that a discount for every payment lasts, and that it was cut at the gateway’s lowest price', async () => {
    open({ 'POST /api/billing/promo-code': () => checked(100, null, true) })
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'FREE' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    expect(await screen.findByTestId('promo-price')).toHaveTextContent('Every payment costs $1 instead of $3.')
    expect(screen.getByTestId('promo-applied')).toHaveTextContent('takes no payment below $1')
  })

  it('applies a code with the Enter key and does not send the checkout by it', async () => {
    const asked = open({ 'POST /api/billing/promo-code': () => checked(150, 1) })
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    const field = screen.getByRole('textbox', { name: 'Your code' })
    fireEvent.change(field, { target: { value: 'spring' } })
    fireEvent.keyDown(field, { key: 'Enter' })

    expect(await screen.findByTestId('promo-applied')).toBeInTheDocument()
    expect(asked.some(({ path }) => path === '/api/billing/checkout')).toBe(false)
  })

  it('takes the code off, and when the period changes, since it was checked for the other one', async () => {
    const asked = open({ 'POST /api/billing/promo-code': () => checked(150, 1) })
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'spring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove the code' }))
    expect(screen.queryByTestId('promo-applied')).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'spring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await screen.findByTestId('promo-applied')
    fireEvent.click(screen.getByRole('radio', { name: /A year/ }))
    expect(screen.queryByTestId('promo-applied')).not.toBeInTheDocument()
    expect(asked.filter(({ path }) => path === '/api/billing/promo-code')).toHaveLength(2)
  })

  it.each([
    [API_ERROR_CODE.PromoCodeInvalid, 404, 'This promo code does not work.'],
    [API_ERROR_CODE.PromoCodeUsed, 409, 'You have used this promo code already.'],
    [API_ERROR_CODE.TooManyAttempts, 429, 'Too many']
  ])(
    'says a refusal of the code, %s, in its own words, and lets the buyer try another',
    async (code, status, words) => {
      open({ 'POST /api/billing/promo-code': () => refusal(code, status) })
      renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

      fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'nope' } })
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(words)
      expect(screen.queryByTestId('promo-applied')).not.toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Your code' })).toHaveValue('nope')
    }
  )

  it('ignores an answer that comes after the buyer changed the period, since it says nothing of this checkout', async () => {
    let answer: (response: Response) => void = () => undefined
    const asked = open({
      'POST /api/billing/promo-code': () => new Promise<Response>((resolve) => (answer = resolve))
    })
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'spring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    fireEvent.click(screen.getByRole('radio', { name: /A year/ }))
    answer(checked(150, 1))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument()
    })
    expect(screen.queryByTestId('promo-applied')).not.toBeInTheDocument()
  })

  it('says when the answer did not come', async () => {
    open({})
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'spring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('does nothing for an empty code', () => {
    const asked = open({})
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Your code' }), { key: 'Enter' })
    expect(asked).toEqual([])
  })

  it('shows the refusal of a checkout whose code stopped working meanwhile', async () => {
    open({
      'POST /api/billing/promo-code': () => checked(150, 1),
      'POST /api/billing/checkout': () => refusal(API_ERROR_CODE.PromoCodeInvalid, 404)
    })
    renderIn('en', <CheckoutButton planId="plus" prices={PRICES} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Your code' }), { target: { value: 'spring' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await screen.findByTestId('promo-applied')
    fireEvent.click(screen.getByRole('button', { name: 'Go to payment' }))

    await waitFor(() => {
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('This promo code does not work.')
    })
  })
})

describe('the words of the promo code on the checkout, in every language', () => {
  it.each([...LOCALES])('has every one in %s, with the refusals of the codes', (locale) => {
    const words = messages[locale]
    for (const key of [
      'promoTitle',
      'promoHint',
      'promoLabel',
      'promoApply',
      'promoApplying',
      'promoRemove',
      'promoFirst',
      'promoPayments',
      'promoForever',
      'promoThen',
      'promoCut'
    ] as const) {
      expect(words.Checkout[key].trim()).not.toBe('')
    }
    for (const failure of [
      API_ERROR_CODE.PromoCodeInvalid,
      API_ERROR_CODE.PromoCodeUsed,
      API_ERROR_CODE.DiscountActive
    ]) {
      expect(words.Errors[FAILURE_TEXT[failure]].trim()).not.toBe('')
    }
  })
})
