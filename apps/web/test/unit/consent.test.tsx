import { fireEvent, screen } from '@testing-library/react'
import type { JSX } from 'react'
import { CookieSettingsButton } from '../../src/components/consent/cookie-settings-button'
import { ConsentProvider } from '../../src/components/consent/consent-provider'
import { CONSENT_COOKIE, parseConsent } from '../../src/lib/analytics/consent'
import { ANALYTICS_EVENT, setMeasuring, trackEvent } from '../../src/lib/analytics/events'
import { renderIn } from './render'

let mockPath = '/en'

jest.mock('next/navigation', () => ({ usePathname: () => mockPath }))
// The script is stood for by its attributes: what loads it is Next's, and the real one needs the network
jest.mock('next/script', () => ({
  __esModule: true,
  default: ({ onReady, ...props }: { onReady: () => void } & Record<string, string>) => (
    <button
      type="button"
      data-testid="umami"
      data-src={props['src']}
      data-site={props['data-website-id']}
      data-auto={props['data-auto-track']}
      onClick={onReady}
    />
  )
}))

const UMAMI = {
  scriptUrl: 'https://analytics.example.test/script.js',
  websiteId: '0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c'
}
const track = jest.fn<undefined, [string?]>()

function storedChoice(): unknown {
  const value = document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${CONSENT_COOKIE}=`))
    ?.slice(CONSENT_COOKIE.length + 1)
  return parseConsent(value)
}

function page(initial: { analytics: boolean } | null, umami: typeof UMAMI | null = UMAMI): JSX.Element {
  return (
    <ConsentProvider initial={initial} umami={umami}>
      <p>page</p>
      <CookieSettingsButton />
    </ConsentProvider>
  )
}

beforeEach(() => {
  mockPath = '/en'
  track.mockClear()
  setMeasuring(false)
  window.umami = { track }
  document.cookie = `${CONSENT_COOKIE}=; Max-Age=0; Path=/`
})

afterEach(() => {
  delete window.umami
})

describe('the cookie notice (task 14.12)', () => {
  it('is nowhere while Umami is not set, and loads nothing', () => {
    renderIn('en', page(null, null))

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cookie settings' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('umami')).not.toBeInTheDocument()
  })

  it.each([
    ['en', 'Cookies and measuring', 'Essential', 'Analytics'],
    ['uk', 'Cookie та вимірювання', 'Необхідні', 'Аналітика']
  ] as const)(
    'greets a visitor who has not chosen in %s with its categories, analytics off, and loads nothing',
    (locale, title, essential, analytics) => {
      renderIn(locale, page(null))

      expect(screen.getByRole('region', { name: title })).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: essential })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: essential })).toBeDisabled()
      expect(screen.getByRole('checkbox', { name: analytics })).not.toBeChecked()
      expect(screen.queryByTestId('umami')).not.toBeInTheDocument()
    }
  )

  it('keeps "accept all" in its cookie, closes, and loads Umami’s script for the site, without its own page views', () => {
    renderIn('en', page(null))

    fireEvent.click(screen.getByRole('button', { name: 'Accept all' }))

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(storedChoice()).toEqual({ analytics: true })
    const script = screen.getByTestId('umami')
    expect(script).toHaveAttribute('data-src', UMAMI.scriptUrl)
    expect(script).toHaveAttribute('data-site', UMAMI.websiteId)
    expect(script).toHaveAttribute('data-auto', 'false')
  })

  it.each(['Essential only', 'Save my choice'])('keeps "%s" without analytics and loads nothing', (name) => {
    renderIn('en', page(null))

    fireEvent.click(screen.getByRole('button', { name }))

    expect(storedChoice()).toEqual({ analytics: false })
    expect(screen.queryByTestId('umami')).not.toBeInTheDocument()
  })

  it('keeps the category the visitor ticked when they save', () => {
    renderIn('en', page(null))

    fireEvent.click(screen.getByRole('checkbox', { name: 'Analytics' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save my choice' }))

    expect(storedChoice()).toEqual({ analytics: true })
  })

  it('does not ask again a visitor who chose, loads the script for one who allowed analytics, and leads back to the choice from the footer', () => {
    renderIn('en', page({ analytics: true }))

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.getByTestId('umami')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }))

    expect(screen.getByRole('region', { name: 'Cookies and measuring' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Analytics' })).toBeChecked()
    expect(screen.getByRole('heading', { name: 'Cookies and measuring' })).toHaveFocus()
  })

  it('measures the public pages once the script has loaded, and sends no page view before', () => {
    renderIn('en', page({ analytics: true }))
    expect(track).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('umami'))

    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith()
    trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    expect(track).toHaveBeenLastCalledWith('sign-up-submitted')
  })

  it('sends nothing from the cabinet or the admin area, although the script is loaded', () => {
    mockPath = '/en/app/bots'
    renderIn('en', page({ analytics: true }))

    fireEvent.click(screen.getByTestId('umami'))
    trackEvent(ANALYTICS_EVENT.SignedIn)

    expect(track).not.toHaveBeenCalled()
  })

  it('stops sending when the visitor withdraws analytics', () => {
    renderIn('en', page({ analytics: true }))
    fireEvent.click(screen.getByTestId('umami'))
    track.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Analytics' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save my choice' }))
    trackEvent(ANALYTICS_EVENT.EmailConfirmed)

    expect(storedChoice()).toEqual({ analytics: false })
    expect(track).not.toHaveBeenCalled()
  })

  it('sends no event without consent, and none when no script has defined Umami', () => {
    trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    expect(track).not.toHaveBeenCalled()

    setMeasuring(true)
    delete window.umami
    expect(() => {
      trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    }).not.toThrow()
  })
})
