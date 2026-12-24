import { fireEvent, screen } from '@testing-library/react'
import type { JSX } from 'react'
import { CookieSettingsButton } from '../../src/components/consent/cookie-settings-button'
import { ConsentProvider } from '../../src/components/consent/consent-provider'
import { CONSENT_COOKIE, consentCookie, readStoredConsent } from '../../src/lib/analytics/consent'
import { ANALYTICS_EVENT, setMeasuring, trackEvent, UMAMI_SCRIPT_ID } from '../../src/lib/analytics/events'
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
      data-id={props['id']}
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
/** What the stub of Umami's script was asked to send: the script's own payload is the address of the page it was loaded on, not the one of now. */
const sent: { url: string; name?: string }[] = []
const STALE = { url: '/en', referrer: '' }

const storedChoice = (): unknown => readStoredConsent(document.cookie)

/** The cookie of a visitor who chose before: the page the server made and the browser agree on it. */
function chose(analytics: boolean): { analytics: boolean } {
  document.cookie = consentCookie({ analytics }, false)
  return { analytics }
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
  sent.length = 0
  setMeasuring(false)
  window.umami = {
    track: (payload) => {
      sent.push(payload(STALE))
    }
  }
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
    // An id that names `window.umami` hides the tracker that the script sets (I-181)
    expect(script).toHaveAttribute('data-id', UMAMI_SCRIPT_ID)
    expect(UMAMI_SCRIPT_ID).not.toBe('umami')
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
    renderIn('en', page(chose(true)))

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.getByTestId('umami')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }))

    expect(screen.getByRole('region', { name: 'Cookies and measuring' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Analytics' })).toBeChecked()
    expect(screen.getByRole('heading', { name: 'Cookies and measuring' })).toHaveFocus()
  })

  it('measures the public pages once the script has loaded, and sends no page view before', () => {
    window.history.pushState({}, '', '/en/sign-up?next=%2Fapp')
    renderIn('en', page(chose(true)))
    expect(sent).toEqual([])

    fireEvent.click(screen.getByTestId('umami'))

    // The address is the one of the page now, without its query, and not the one the script was loaded on
    expect(sent).toEqual([{ ...STALE, url: '/en/sign-up' }])
    trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    expect(sent.at(-1)).toEqual({ ...STALE, url: '/en/sign-up', name: 'sign-up-submitted' })
  })

  it.each(['/en/app/bots', '/uk/admin/users'])(
    'loads nothing and sends nothing on %s, the cabinet and the admin area',
    (path) => {
      mockPath = path
      renderIn('en', page(chose(true)))

      expect(screen.queryByTestId('umami')).not.toBeInTheDocument()
      trackEvent(ANALYTICS_EVENT.SignedIn)
      expect(sent).toEqual([])
    }
  )

  it('stops sending when a page the browser kept shows a choice that another tab has taken back', () => {
    renderIn('en', page(chose(true)))
    fireEvent.click(screen.getByTestId('umami'))
    sent.length = 0
    document.cookie = consentCookie({ analytics: false }, false)

    trackEvent(ANALYTICS_EVENT.EmailConfirmed)
    expect(sent).toEqual([])
  })

  it('asks again when the page was made with a choice that the cookie no longer holds', () => {
    document.cookie = `${CONSENT_COOKIE}=; Max-Age=0; Path=/`
    renderIn('en', page({ analytics: true }))

    expect(screen.getByRole('region', { name: 'Cookies and measuring' })).toBeInTheDocument()
    expect(screen.queryByTestId('umami')).not.toBeInTheDocument()
  })

  it('stops sending when the visitor withdraws analytics', () => {
    renderIn('en', page(chose(true)))
    fireEvent.click(screen.getByTestId('umami'))
    sent.length = 0

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Analytics' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save my choice' }))
    trackEvent(ANALYTICS_EVENT.EmailConfirmed)

    expect(storedChoice()).toEqual({ analytics: false })
    expect(sent).toEqual([])
  })

  it('sends no event without consent, and none when no script has defined Umami', () => {
    trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    expect(sent).toEqual([])

    setMeasuring(true)
    document.cookie = consentCookie({ analytics: true }, false)
    delete window.umami
    expect(() => {
      trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    }).not.toThrow()
  })

  it('never throws when what window.umami holds is not a tracker, or the tracker throws (I-181)', () => {
    setMeasuring(true)
    document.cookie = consentCookie({ analytics: true }, false)
    // A browser makes the element of an id a property of the window: here it is the script's own element
    window.umami = document.createElement('script') as unknown as typeof window.umami
    expect(() => {
      trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
    }).not.toThrow()

    window.umami = {
      track: () => {
        throw new Error('the tracker failed')
      }
    }
    expect(() => {
      trackEvent(ANALYTICS_EVENT.SignedIn)
    }).not.toThrow()
    expect(sent).toEqual([])
  })
})
