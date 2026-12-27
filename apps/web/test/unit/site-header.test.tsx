import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { SiteShell, type SiteAccess } from '../../src/components/shell/site-shell'
import { LOCALES, type Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { renderIn } from './render'

const mockPathname = jest.fn<string, []>()

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

/** A visitor with nothing hidden from them and the sign-up open. */
const VISITOR: SiteAccess = {
  botsLibrary: true,
  socialProject: true,
  examples: true,
  signedIn: false,
  signUpOpen: true
}

beforeEach(() => {
  mockPathname.mockReturnValue('/en')
})

const header = (): HTMLElement => screen.getByRole('banner')
const navigation = (): HTMLElement => within(header()).getByRole('navigation')

function show(locale: Locale, access: SiteAccess, supportUrl: string | null = null): ReturnType<typeof renderIn> {
  return renderIn(
    locale,
    <SiteShell supportUrl={supportUrl} access={access}>
      page
    </SiteShell>
  )
}

/** Opens a menu as a keyboard does: Enter on its focused button. */
function open(button: HTMLElement): void {
  button.focus()
  fireEvent.keyDown(button, { key: 'Enter' })
}

describe('the header of the website (I-226)', () => {
  it('has the navigation in its middle: Services, Pricing, Bots library and Documentation, in this order, and the ways in on its right', () => {
    show('en', VISITOR)

    const nav = within(navigation())
    expect(nav.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Services',
      'Pricing',
      'Bots library',
      'Documentation'
    ])
    expect(nav.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/en/plans')
    expect(nav.getByRole('link', { name: 'Bots library' })).toHaveAttribute('href', '/en/bots-library')
    expect(nav.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/en/docs')
    expect(within(header()).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/sign-in')
    expect(within(header()).getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/en/sign-up')
    expect(within(header()).queryByRole('link', { name: 'Cabinet' })).not.toBeInTheDocument()
    // Neither is the primary button: that is the landing page's first screen
    expect(within(header()).getByRole('link', { name: 'Sign in' })).not.toHaveClass('bg-primary')
    expect(within(header()).getByRole('link', { name: 'Sign up' })).not.toHaveClass('bg-primary')
  })

  it('opens the menu Services by the keyboard, tells a screen reader that it is open, and sets the social project apart by a line', async () => {
    show('en', VISITOR)
    const services = within(navigation()).getByRole('button', { name: 'Services' })
    expect(services).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    open(services)

    expect(services).toHaveAttribute('aria-expanded', 'true')
    const menu = screen.getByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['How it works', 'Use cases', 'The social project'])
    expect(within(menu).getByRole('menuitem', { name: 'How it works' })).toHaveAttribute('href', '/en#how')
    expect(within(menu).getByRole('menuitem', { name: 'Use cases' })).toHaveAttribute('href', '/en#examples')
    expect(within(menu).getByRole('menuitem', { name: 'The social project' })).toHaveAttribute(
      'href',
      '/en/social-project'
    )
    // The line stands between the two sections and the social project
    const children = [...menu.children].map((child) => child.getAttribute('role'))
    expect(children).toEqual(['menuitem', 'menuitem', 'separator', 'menuitem'])
    fireEvent.keyDown(within(menu).getAllByRole('menuitem')[0] as HTMLElement, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })
    expect(services).toHaveAttribute('aria-expanded', 'false')
  })

  it('marks the entry of the open page as the current one', () => {
    mockPathname.mockReturnValue('/en/docs/first-bot')
    show('en', VISITOR)

    expect(within(navigation()).getByRole('link', { name: 'Documentation' })).toHaveAttribute('aria-current', 'page')
    expect(within(navigation()).getByRole('link', { name: 'Pricing' })).not.toHaveAttribute('aria-current')
    expect(within(navigation()).getByRole('link', { name: 'Bots library' })).not.toHaveAttribute('aria-current')
  })

  it('marks the menu Services as current on the page of the social project', () => {
    mockPathname.mockReturnValue('/en/social-project')
    show('en', VISITOR)

    expect(within(navigation()).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-current', 'true')
  })

  it('shows "Cabinet" to a person who is signed in, and neither of the ways in', () => {
    show('en', { ...VISITOR, signedIn: true })

    expect(within(header()).getByRole('link', { name: 'Cabinet' })).toHaveAttribute('href', '/en/app')
    expect(within(header()).queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(within(header()).queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('has no "Sign up" while the sign-up is closed, in the header and in the phone menu, and keeps "Sign in"', () => {
    show('en', { ...VISITOR, signUpOpen: false })

    expect(within(header()).getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(within(header()).queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
    open(within(header()).getByRole('button', { name: 'Menu' }))
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('has no "Use cases" while the section is not on the landing page', () => {
    const { container } = show('en', { ...VISITOR, examples: false })

    open(within(navigation()).getByRole('button', { name: 'Services' }))

    expect(
      within(screen.getByRole('menu'))
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual(['How it works', 'The social project'])
    expect(container.innerHTML).not.toContain('#examples')
  })

  it('has one button on a phone that opens a menu with the same entries, and "Sign up" and "Support us", which the header has no room for there', async () => {
    show('en', VISITOR, 'https://donate.example.test/flow')
    const button = within(header()).getByRole('button', { name: 'Menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')

    open(button)

    expect(button).toHaveAttribute('aria-expanded', 'true')
    const menu = screen.getByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
    ).toEqual([
      'How it works',
      'Use cases',
      'The social project',
      'Pricing',
      'Bots library',
      'Documentation',
      'Sign up',
      'Support us'
    ])
    expect(within(menu).getByRole('menuitem', { name: 'Support us' })).toHaveAttribute('target', '_blank')
    expect(within(menu).getByRole('menuitem', { name: 'Pricing' })).toHaveAttribute('href', '/en/plans')
    fireEvent.keyDown(within(menu).getAllByRole('menuitem')[0] as HTMLElement, { key: 'Escape' })
    await waitFor(() => {
      expect(button).toHaveFocus()
    })
  })

  it.each(LOCALES)('says every entry in its own words in %s', (locale) => {
    show(locale, VISITOR)
    const words = messages[locale]

    expect(within(navigation()).getByRole('button', { name: words.Site.nav.services })).toBeInTheDocument()
    for (const name of [words.Site.nav.pricing, words.BotsLibrary.link, words.Site.nav.docs]) {
      expect(within(navigation()).getByRole('link', { name })).toBeInTheDocument()
    }
    expect(within(header()).getByRole('link', { name: words.Site.nav.signIn })).toBeInTheDocument()
    expect(within(header()).getByRole('link', { name: words.Site.nav.signUp })).toBeInTheDocument()
    expect(within(header()).getByRole('navigation')).toHaveAccessibleName(words.Site.nav.label)
    expect(within(header()).getByRole('button', { name: words.Site.nav.menu })).toBeInTheDocument()
  })
})

describe('what the header keeps from a visitor who may not see it (I-226)', () => {
  const HIDDEN: SiteAccess = { ...VISITOR, botsLibrary: false, socialProject: false }

  it.each(LOCALES)('has no word of the bots library or the social project in %s, open menus included', (locale) => {
    const { container } = show(locale, HIDDEN)
    const words = messages[locale]
    const hidden = [
      words.BotsLibrary.link,
      words.Landing.more.social.title,
      words.Landing.more.library.title,
      'bots-library',
      'social-project'
    ]

    open(within(navigation()).getByRole('button', { name: words.Site.nav.services }))
    const services = screen.getByRole('menu').textContent
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0] as HTMLElement, { key: 'Escape' })

    for (const text of [container.innerHTML, services]) {
      for (const word of hidden) expect(text).not.toContain(word)
    }
  })

  it('shows each of the two on its own to a visitor who may open only that one', () => {
    const { unmount, container } = show('en', { ...VISITOR, socialProject: false })
    expect(container.innerHTML).toContain('Bots library')
    expect(container.innerHTML).not.toContain('social-project')
    unmount()

    const second = show('en', { ...VISITOR, botsLibrary: false })
    expect(second.container.innerHTML).not.toContain('bots-library')
    open(within(navigation()).getByRole('button', { name: 'Services' }))
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'The social project' })).toBeInTheDocument()
  })
})
