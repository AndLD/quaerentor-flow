import { act, fireEvent, screen, within } from '@testing-library/react'
import { TelegramCard } from '../../src/components/settings/telegram-card'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/settings' }))

const URL_OF = 'https://t.me/flow_test_bot?start=abc'
const later = '2026-12-21T10:10:00.000Z'
const card = (): HTMLElement => screen.getByRole('region', { name: 'Telegram chat' })
const tick = (): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(3000)
  })

describe('the card of the Telegram chat', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('shows nothing where the service has no bot, or where it cannot be asked', async () => {
    stubApi({ 'GET /api/account/telegram': () => json({ available: false }) })
    renderIn('en', <TelegramCard />)
    await tick()
    stubApi({})
    renderIn('en', <TelegramCard />)
    await tick()

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('gives the link, waits for Start, and says which account was joined; then leaves', async () => {
    let state: object = { available: true }
    const asked = stubApi({
      'GET /api/account/telegram': () => json(state),
      'POST /api/account/telegram/link': () => {
        state = { available: true, link: { state: 'waiting', expiresAt: later } }
        return json({ url: URL_OF, expiresAt: later }, 201)
      },
      'DELETE /api/account/telegram': () => {
        state = { available: true }
        return json({ deleted: true })
      }
    })
    renderIn('en', <TelegramCard />)
    await tick()

    fireEvent.click(within(card()).getByRole('button', { name: 'Join my Telegram' }))
    await tick()
    expect(within(card()).getByRole('link', { name: 'Open Telegram' })).toHaveAttribute('href', URL_OF)
    expect(within(card()).getByRole('img', { name: 'QR code of the link to the Telegram bot' })).toBeInTheDocument()

    state = { available: true, chat: { name: '@ann', joinedAt: later } }
    await tick()
    expect(card()).toHaveTextContent('Joined: @ann')
    expect(within(card()).queryByRole('link', { name: 'Open Telegram' })).not.toBeInTheDocument()

    fireEvent.click(within(card()).getByRole('button', { name: 'Leave' }))
    await tick()
    expect(card()).not.toHaveTextContent('Joined')
    expect(asked.map(({ method }) => method)).toContain('DELETE')
  })

  it('offers to move a chat joined to another account, and asks for it by a new link', async () => {
    const asked = stubApi({
      'GET /api/account/telegram': () => json({ available: true, link: { state: 'taken', expiresAt: later } }),
      'POST /api/account/telegram/link': () => json({ url: URL_OF, expiresAt: later }, 201)
    })
    renderIn('en', <TelegramCard />)
    await tick()

    expect(card()).toHaveTextContent('joined to another account')
    fireEvent.click(within(card()).getByRole('button', { name: 'Move the chat here' }))
    await tick()

    expect(asked.find(({ method }) => method === 'POST')?.body).toEqual({ move: true })
  })

  it('says when the link ended with no Start, and offers a new one', async () => {
    let state: object = { available: true }
    stubApi({
      'GET /api/account/telegram': () => json(state),
      'POST /api/account/telegram/link': () => {
        state = { available: true, link: { state: 'waiting', expiresAt: later } }
        return json({ url: URL_OF, expiresAt: later }, 201)
      }
    })
    renderIn('en', <TelegramCard />)
    await tick()
    fireEvent.click(within(card()).getByRole('button', { name: 'Join my Telegram' }))
    await tick()

    state = { available: true }
    await tick()

    expect(card()).toHaveTextContent('The link ended before Start was pressed')
    expect(within(card()).getByRole('button', { name: 'Join my Telegram' })).toBeInTheDocument()
  })

  it('says when a link or the leaving does not work', async () => {
    stubApi({
      'GET /api/account/telegram': () => json({ available: true, chat: { name: 'Ann', joinedAt: later } })
    })
    renderIn('en', <TelegramCard />)
    await tick()

    fireEvent.click(within(card()).getByRole('button', { name: 'Join another Telegram account' }))
    await tick()
    expect(within(card()).getByRole('alert')).toHaveTextContent('That did not work')
    fireEvent.click(within(card()).getByRole('button', { name: 'Leave' }))
    await tick()
    expect(within(card()).getByRole('alert')).toHaveTextContent('That did not work')
  })
})
