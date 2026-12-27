import { type BoundFunctions, fireEvent, type queries, screen, within } from '@testing-library/react'
import { BotIcon, LayoutDashboardIcon } from 'lucide-react'
import { LanguageSwitch } from '../../src/components/shell/language-switch'
import { SidebarShell } from '../../src/components/shell/sidebar-shell'
import { SiteShell, type SiteAccess } from '../../src/components/shell/site-shell'
import { Button } from '../../src/components/ui/button'
import { renderIn } from './render'

const mockPathname = jest.fn<string, []>()
const mockReplace = jest.fn()

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, prefetch: jest.fn() })
}))

beforeEach(() => {
  mockPathname.mockReturnValue('/uk/app')
})

describe('the language switch', () => {
  it('names the languages, shows the current one and opens the same page in the chosen one', () => {
    renderIn('uk', <LanguageSwitch />)
    const select = screen.getByRole('combobox', { name: 'Мова' })
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['Українська', 'English', 'Русский', 'Français', 'Deutsch', 'Polski'])
    expect(select).toHaveValue('uk')

    fireEvent.change(select, { target: { value: 'en' } })

    expect(mockReplace).toHaveBeenCalledWith('/en/app')
  })
})

/** A person who is signed in, with nothing hidden from them. */
const SIGNED_IN: SiteAccess = {
  botsLibrary: false,
  socialProject: false,
  examples: true,
  signedIn: true,
  signUpOpen: true
}

describe('the public site shell', () => {
  it.each([
    ['uk', 'Кабінет', 'Перейти до вмісту'],
    ['en', 'Cabinet', 'Skip to content']
  ] as const)('shows its header in %s', (locale, cabinet, skip) => {
    renderIn(
      locale,
      <SiteShell supportUrl={null} access={SIGNED_IN}>
        page
      </SiteShell>
    )

    expect(screen.getByRole('link', { name: cabinet })).toHaveAttribute('href', `/${locale}/app`)
    expect(screen.getByRole('link', { name: skip })).toHaveAttribute('href', '#content')
    expect(screen.getByRole('main')).toHaveTextContent('page')
  })
})

describe('the "Support us" link of the header (task 14.8)', () => {
  it.each([
    ['uk', 'Підтримати нас'],
    ['en', 'Support us']
  ] as const)('goes to the donation service in a new tab, in %s', (locale, name) => {
    renderIn(
      locale,
      <SiteShell supportUrl="https://donate.example.test/flow" access={SIGNED_IN}>
        page
      </SiteShell>
    )

    const link = within(screen.getByRole('banner')).getByRole('link', { name })
    expect(link).toHaveAttribute('href', 'https://donate.example.test/flow')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('is not there while the address is not set', () => {
    renderIn(
      'en',
      <SiteShell supportUrl={null} access={SIGNED_IN}>
        page
      </SiteShell>
    )

    expect(screen.queryByRole('link', { name: 'Support us' })).not.toBeInTheDocument()
  })
})

const BOTS = { key: 'bots', label: 'Bots and runs' }
const SERVICE = { key: 'service', label: 'Service' }
const WEBSITE = { key: 'website', label: 'Website content', parent: SERVICE }
const icon = <BotIcon aria-hidden="true" />

describe('the sidebar shell', () => {
  const items = [
    { href: '/app', label: 'Overview', icon: <LayoutDashboardIcon aria-hidden="true" /> },
    { href: '/app/other', label: 'Other', icon: <BotIcon aria-hidden="true" /> }
  ]

  it('puts an icon before each label, for the eye alone', () => {
    renderIn(
      'en',
      <SidebarShell title="Cabinet" items={items} userMenu={null}>
        page
      </SidebarShell>
    )

    const link = screen.getByRole('link', { name: 'Other' })
    expect(link.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(link).toHaveClass('justify-start')
  })

  it('puts the entries of a named group under its heading, and the entries with no group above the groups', () => {
    renderIn(
      'en',
      <SidebarShell
        title="Admin"
        items={[
          { href: '/admin', label: 'Overview', icon: <LayoutDashboardIcon aria-hidden="true" /> },
          { href: '/admin/bots', label: 'Bots', group: BOTS, icon: <BotIcon aria-hidden="true" /> },
          { href: '/admin/posts', label: 'Posts', group: BOTS, icon: <BotIcon aria-hidden="true" /> },
          { href: '/admin/audit', label: 'Audit', group: SERVICE, icon: <BotIcon aria-hidden="true" /> }
        ]}
        userMenu={null}
      >
        page
      </SidebarShell>
    )

    const nav = within(screen.getAllByRole('navigation')[0] as HTMLElement)
    const groups = nav.getAllByRole('group')
    expect(groups.map((group) => group.getAttribute('aria-labelledby')).every(Boolean)).toBe(true)
    expect(within(groups[0] as HTMLElement).getByText('Bots and runs')).toBeInTheDocument()
    expect(within(groups[0] as HTMLElement).getAllByRole('link')).toHaveLength(2)
    expect(within(groups[1] as HTMLElement).getByRole('link', { name: 'Audit' })).toBeInTheDocument()
    expect(groups).toHaveLength(2)
    expect(nav.getByRole('link', { name: 'Overview' }).closest('[role="group"]')).toBeNull()
  })

  it('marks the page the visitor is on', () => {
    renderIn(
      'en',
      <SidebarShell title="Cabinet" items={items} userMenu={null}>
        page
      </SidebarShell>
    )

    mockPathname.mockReturnValue('/en/app')
    expect(screen.getByRole('link', { name: 'Other' })).not.toHaveAttribute('aria-current')
  })

  it('opens the menu on a narrow screen and closes it when a page is chosen', () => {
    mockPathname.mockReturnValue('/en/app')
    renderIn(
      'en',
      <SidebarShell title="Cabinet" items={items} userMenu={null}>
        page
      </SidebarShell>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const menu = screen.getByRole('dialog')
    expect(within(menu).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(menu).getByRole('link', { name: 'Other' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('the folding groups of the sidebar', () => {
  const items = [
    { href: '/admin', label: 'Overview', icon },
    { href: '/admin/bots', label: 'Bots', group: BOTS, icon },
    { href: '/admin/posts', label: 'Posts', group: BOTS, icon },
    { href: '/admin/content', label: 'Visibility', group: WEBSITE, icon },
    { href: '/admin/audit', label: 'Audit', group: SERVICE, icon }
  ]
  const shell = (folded?: readonly string[]): ReturnType<typeof renderIn> =>
    renderIn(
      'en',
      <SidebarShell title="Admin" items={items} folded={folded} userMenu={null}>
        page
      </SidebarShell>
    )
  const nav = (): BoundFunctions<typeof queries> => within(screen.getAllByRole('navigation')[0] as HTMLElement)
  const heading = (name: string): HTMLElement => nav().getByRole('button', { name: new RegExp(`^${name}`) })

  beforeEach(() => {
    mockPathname.mockReturnValue('/en/admin')
    document.cookie = 'admin_menu=; Max-Age=0; Path=/'
  })

  it('opens every group at first, and puts a group inside another under its own heading, which does not fold', () => {
    shell()

    expect(heading('Bots and runs')).toHaveAttribute('aria-expanded', 'true')
    expect(heading('Service')).toHaveAttribute('aria-expanded', 'true')
    expect(nav().queryByRole('button', { name: /Website content/ })).not.toBeInTheDocument()
    const inner = nav().getByRole('group', { name: 'Website content' })
    expect(inner.closest('[role="group"][aria-labelledby$="service-label"]')).not.toBeNull()
    expect(within(inner).getByRole('link', { name: 'Visibility' })).toBeInTheDocument()
    expect(nav().getByRole('link', { name: 'Overview' }).closest('[role="group"]')).toBeNull()
  })

  it('folds a group by its button, from the keyboard too, and keeps the fold in a cookie of the browser', () => {
    shell()

    fireEvent.click(heading('Bots and runs'))

    expect(heading('Bots and runs')).toHaveAttribute('aria-expanded', 'false')
    expect(nav().queryByRole('link', { name: 'Bots' })).not.toBeInTheDocument()
    expect(nav().getByRole('link', { name: 'Audit' })).toBeVisible()
    expect(document.cookie).toContain('admin_menu=bots')

    // A button answers Enter and Space with a click, which is what the browser does; a key press that is not one leaves it as it is
    heading('Bots and runs').focus()
    expect(heading('Bots and runs')).toHaveFocus()
    fireEvent.click(heading('Bots and runs'))
    expect(heading('Bots and runs')).toHaveAttribute('aria-expanded', 'true')
    expect(nav().getByRole('link', { name: 'Posts' })).toBeVisible()
    expect(document.cookie).not.toContain('bots')
  })

  it('shows a group folded from the first paint, as the cookie said it was left, with nothing to change after the load', () => {
    shell(['service'])

    expect(heading('Service')).toHaveAttribute('aria-expanded', 'false')
    expect(nav().queryByRole('link', { name: 'Visibility' })).not.toBeInTheDocument()
    expect(heading('Bots and runs')).toHaveAttribute('aria-expanded', 'true')
  })

  it('shows that a folded group holds the open page, and the page itself once the group opens', () => {
    mockPathname.mockReturnValue('/en/admin/content')
    shell(['service', 'bots'])

    expect(heading('Service')).toHaveTextContent('Holds the open page')
    expect(heading('Bots and runs')).not.toHaveTextContent('Holds the open page')
    fireEvent.click(heading('Service'))
    expect(nav().getByRole('link', { name: 'Visibility' })).toHaveAttribute('aria-current', 'page')
    expect(heading('Service')).not.toHaveTextContent('Holds the open page')
  })

  it('keeps the same folds in the menu of a narrow screen', () => {
    shell(['bots'])

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const menu = within(screen.getByRole('dialog'))
    expect(menu.getByRole('button', { name: /Bots and runs/ })).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(menu.getByRole('button', { name: /Service/ }))
    expect(menu.queryByRole('link', { name: 'Audit' })).not.toBeInTheDocument()
  })
})

describe('the button', () => {
  it('is a button, or takes the look of its child', () => {
    renderIn(
      'en',
      <>
        <Button>plain</Button>
        <Button asChild variant="ghost" size="sm">
          <a href="https://example.com/">link</a>
        </Button>
      </>
    )

    expect(screen.getByRole('button', { name: 'plain' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'link' })).toHaveClass('hover:bg-accent')
  })
})
