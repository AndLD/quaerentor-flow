import type { JSX } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { messages } from '../../src/i18n/messages'
import { BotTitle } from '../../src/components/bots/bot-title'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const PATH = `/api/bots/${BOT_ID}`

beforeEach(() => {
  jest.clearAllMocks()
})

const pencil = (): HTMLElement => screen.getByRole('button', { name: 'Rename the bot' })
const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Name of the bot' })
const open = (): void => {
  fireEvent.click(pencil())
}
const type = (value: string): void => {
  fireEvent.change(field(), { target: { value } })
}

describe('the title of a bot, where it is renamed', () => {
  it('is the heading of the page, with a pencil that can be reached by the keyboard', () => {
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(pencil()).toBeEnabled()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('becomes a field with the name selected, and the heading stays', () => {
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()

    const input = field() as HTMLTextAreaElement
    expect(input).toHaveValue('News')
    expect(input).toHaveFocus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(4)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(screen.getByRole('button', { name: 'Save the name' })).toBeEnabled()
  })

  it('is saved by the button, shows the new name at once, reads the page again and gives the focus back to the pencil', async () => {
    const asked = stubApi({ [`PATCH ${PATH}`]: () => json({ id: BOT_ID, name: 'Daily' }) })
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type(' Daily ')
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })
    expect(asked).toEqual([{ method: 'PATCH', path: PATH, body: { name: 'Daily' } }])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Daily')
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    expect(pencil()).toHaveFocus()
  })

  it('is saved by Enter, which makes no new line', async () => {
    const asked = stubApi({ [`PATCH ${PATH}`]: () => json({ id: BOT_ID, name: 'Daily' }) })
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.keyDown(field(), { key: 'Enter' })

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })
    expect(asked).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Daily')
  })

  it('keeps the form of a pasted line break out of the name', () => {
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily\nnews')

    expect(field()).toHaveValue('Daily news')
  })

  it('puts the old name back on Escape, and sends nothing', () => {
    const asked = stubApi({})
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(pencil()).toHaveFocus()
    expect(asked).toEqual([])
    open()
    expect(field()).toHaveValue('News')
  })

  it('sends nothing for the name that was not changed', () => {
    const asked = stubApi({})
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('is not saved by leaving the field, which keeps what was typed', () => {
    const asked = stubApi({})
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.blur(field())

    expect(asked).toEqual([])
    expect(field()).toHaveValue('Daily')
  })

  it('waits with the button off while it is saved, and the field keeps the text', async () => {
    let answer: (response: Response) => void = () => undefined
    stubApi({
      [`PATCH ${PATH}`]: () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        })
    })
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))

    expect(await screen.findByRole('button', { name: 'Saving the name…' })).toBeDisabled()
    expect(field()).toHaveValue('Daily')
    answer(json({ id: BOT_ID, name: 'Daily' }))
    await waitFor(() => {
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })
  })

  it('refuses an empty name with the reason beside the field, which stays open with what was typed', () => {
    const asked = stubApi({})
    renderIn('uk', <BotTitle botId={BOT_ID} name="Новини" />)

    fireEvent.click(screen.getByRole('button', { name: 'Перейменувати бота' }))
    const input = screen.getByRole('textbox', { name: 'Назва бота' })
    fireEvent.change(input, { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти назву' }))

    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Введіть назву до 100 символів.')
    expect(input).toHaveValue(' ')
    expect(asked).toEqual([])
  })

  it('shows what the API refused, and keeps the field open with the text', async () => {
    stubApi({ [`PATCH ${PATH}`]: () => refusal('validation_failed') })
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(field()).toHaveValue('Daily')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(screen.getByRole('button', { name: 'Save the name' })).toBeEnabled()
    expect(mockRouter.refresh).not.toHaveBeenCalled()
  })

  it('keeps the field open with the text when the request fails, and can be saved again', async () => {
    stubApi({})
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(field()).toHaveValue('Daily')
    expect(screen.getByRole('button', { name: 'Save the name' })).toBeEnabled()
  })

  it('does not save by Shift+Enter, and sends once for a second press while it waits', async () => {
    let answer: (response: Response) => void = () => undefined
    const asked = stubApi({
      [`PATCH ${PATH}`]: () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        })
    })
    renderIn('en', <BotTitle botId={BOT_ID} name="News" />)

    open()
    type('Daily')
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true })
    expect(asked).toEqual([])
    fireEvent.keyDown(field(), { key: 'Enter' })
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    fireEvent.keyDown(field(), { key: 'Enter' })
    answer(json({ id: BOT_ID, name: 'Daily' }))

    await waitFor(() => {
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })
    expect(asked).toHaveLength(1)
  })

  it('shows the name that the page reads again, in place of the one that was saved', async () => {
    stubApi({ [`PATCH ${PATH}`]: () => json({ id: BOT_ID, name: 'Daily' }) })
    const page = (name: string): JSX.Element => (
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <BotTitle botId={BOT_ID} name={name} />
      </NextIntlClientProvider>
    )
    const { rerender } = render(page('News'))
    open()
    type('Daily')
    fireEvent.keyDown(field(), { key: 'Enter' })
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Daily')
    })

    rerender(page('Renamed elsewhere'))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Renamed elsewhere')
  })
})
