import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { HeaderSearch } from '../../src/components/finder/header-search'
import { LAND_EVENT } from '../../src/lib/finder/land'
import { BOT_SLOT, type FinderAnswer } from '../../src/lib/finder/types'
import { renderIn } from './render'

// The search of the header (I-246): one request for the list, then everything in the browser.

let mockPathname = '/app'
jest.mock('../../src/i18n/navigation', () => ({
  usePathname: () => mockPathname,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  )
}))

const ANSWER: FinderAnswer = {
  items: [
    { name: 'Settings', trail: ['Settings'], text: 'Your profile', words: 'account', href: '/app/settings' },
    {
      name: 'Topics',
      trail: ['Bot', 'Search', 'Topics'],
      text: 'What the bot looks for',
      words: 'subjects',
      href: `/app/bots/${BOT_SLOT}/search#topics`,
      bots: [0, 1]
    },
    {
      name: 'Channels',
      trail: ['Bot', 'Channels'],
      text: 'Where the bot posts',
      words: 'telegram',
      href: `/app/bots/${BOT_SLOT}/channels`,
      bots: [1]
    }
  ],
  bots: [
    { id: 'a', name: 'News' },
    { id: 'b', name: 'Weather' }
  ]
}

const mockFetch = jest.fn()

beforeEach(() => {
  mockPathname = '/app'
  mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve(ANSWER) })
  globalThis.fetch = mockFetch
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  })) as unknown as typeof window.matchMedia
})

const box = (): HTMLElement => screen.getByRole('combobox', { name: 'Search pages and settings' })

async function type(text: string): Promise<void> {
  fireEvent.focus(box())
  await waitFor(() => {
    expect(mockFetch).toHaveBeenCalled()
  })
  fireEvent.change(box(), { target: { value: text } })
}

describe('the search of the header', () => {
  it('asks the server for its list once, never for a letter, and matches in the browser', async () => {
    renderIn('en', <HeaderSearch area="/app" />)
    await type('s')
    await type('set')
    await type('settings')

    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch).toHaveBeenCalledWith('/en/app/finder', expect.objectContaining({ credentials: 'same-origin' }))
    expect(JSON.stringify(mockFetch.mock.calls)).not.toContain('settings')
    expect(screen.getByRole('option', { name: /Settings/ })).toHaveAttribute('href', '/app/settings')
    expect(screen.getByTestId('finder-status')).toHaveTextContent('1 suggestion')
  })

  it('marks the matched part, shows the path, and says when nothing is found', async () => {
    renderIn('en', <HeaderSearch area="/app" />)
    await type('top')

    const option = await screen.findByRole('option', { name: /Topics/ })
    expect(option.querySelector('mark')).toHaveTextContent('Top')
    expect(option).toHaveTextContent('Bot, Search, Topics')

    fireEvent.change(box(), { target: { value: 'zzzzzz' } })
    expect(screen.queryByRole('option')).toBeNull()
    expect(screen.getByTestId('finder-status')).toHaveTextContent('Nothing found')
  })

  it('is a combobox for a keyboard: arrows choose, Enter leads, Escape closes, and a screen reader is told what is chosen', async () => {
    renderIn('en', <HeaderSearch area="/app" />)
    await type('bot')
    const options = await screen.findAllByRole('option')
    expect(options.length).toBeGreaterThan(1)
    expect(box()).toHaveAttribute('aria-expanded', 'true')
    expect(box()).toHaveAttribute('aria-activedescendant', options[0]?.id)

    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    expect(box()).toHaveAttribute('aria-activedescendant', options[1]?.id)
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    expect(box()).toHaveAttribute('aria-activedescendant', options[options.length - 1]?.id)

    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box()).toHaveAttribute('aria-expanded', 'false')
    expect(box()).toHaveValue('')
  })

  it('asks which bot for a setting of a bot elsewhere, leads straight on the page of a bot, and straight when there is one bot', async () => {
    const listener = jest.fn()
    window.addEventListener(LAND_EVENT, listener)
    renderIn('en', <HeaderSearch area="/app" />)
    await type('topics')
    fireEvent.click(await screen.findByRole('option', { name: /Topics/ }))
    expect(screen.getByRole('listbox', { name: 'Which bot?' })).toBeInTheDocument()
    expect(screen.getAllByRole('option').map((option) => option.getAttribute('href'))).toEqual([
      '/app/bots/a/search#topics',
      '/app/bots/b/search#topics'
    ])
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.getByRole('option', { name: /Topics/ })).toBeInTheDocument()

    fireEvent.change(box(), { target: { value: 'channels' } })
    expect(screen.getByRole('option', { name: /Channels/ })).toHaveAttribute('href', '/app/bots/b/channels')

    fireEvent.click(screen.getByRole('option', { name: /Channels/ }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener(LAND_EVENT, listener)
  })

  it('puts the settings of the open bot first', async () => {
    mockPathname = '/app/bots/b/runs'
    renderIn('en', <HeaderSearch area="/app" />)
    await type('topics')
    expect(await screen.findByRole('option', { name: /Topics/ })).toHaveAttribute('href', '/app/bots/b/search#topics')
  })

  it('opens by / and by Ctrl+K, except while a field is being typed in', () => {
    renderIn('en', <HeaderSearch area="/admin" />)
    fireEvent.keyDown(document.body, { key: '/' })
    expect(box()).toHaveFocus()
    box().blur()
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
    expect(box()).toHaveFocus()
    expect(mockFetch).toHaveBeenCalledWith('/en/admin/finder', expect.anything())
    fireEvent.change(box(), { target: { value: 'a/b' } })
    expect(box()).toHaveValue('a/b')
    fireEvent.keyDown(box(), { key: '/' })
    expect(box()).toHaveValue('a/b')
  })

  it('opens over the whole width from an icon on a phone, and closes by its button', async () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    })) as unknown as typeof window.matchMedia
    renderIn('en', <HeaderSearch area="/app" />)
    fireEvent.click(screen.getByRole('button', { name: 'Jump to a page or a setting' }))
    await waitFor(() => {
      expect(box()).toHaveFocus()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close the search' }))
    expect(screen.queryByRole('button', { name: 'Close the search' })).toBeNull()
    fireEvent.keyDown(document.body, { key: '/' })
    expect(await screen.findByRole('button', { name: 'Close the search' })).toBeInTheDocument()
  })

  it('says so when the list cannot be had, and asks again at the next opening', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, json: () => Promise.resolve({}) })
    renderIn('en', <HeaderSearch area="/app" />)
    fireEvent.focus(box())
    fireEvent.change(box(), { target: { value: 'set' } })
    await waitFor(() => {
      expect(screen.getByTestId('finder-status')).toHaveTextContent('The search is not available now.')
    })
    fireEvent.blur(box())
    fireEvent.focus(box())
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByRole('option', { name: /Settings/ })).toBeInTheDocument()
  })
})
