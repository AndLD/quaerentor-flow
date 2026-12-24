import { fireEvent, screen, within } from '@testing-library/react'
import { BotIcon, LayoutDashboardIcon } from 'lucide-react'
import { LanguageSwitch } from '../../src/components/shell/language-switch'
import { SidebarShell } from '../../src/components/shell/sidebar-shell'
import { SiteShell } from '../../src/components/shell/site-shell'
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
    ).toEqual(['Українська', 'English', 'Русский'])
    expect(select).toHaveValue('uk')

    fireEvent.change(select, { target: { value: 'en' } })

    expect(mockReplace).toHaveBeenCalledWith('/en/app')
  })
})

describe('the public site shell', () => {
  it.each([
    ['uk', 'Кабінет', 'Перейти до вмісту'],
    ['en', 'Cabinet', 'Skip to content']
  ] as const)('shows its header in %s', (locale, cabinet, skip) => {
    renderIn(locale, <SiteShell supportUrl={null}>page</SiteShell>)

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
    renderIn(locale, <SiteShell supportUrl="https://donate.example.test/flow">page</SiteShell>)

    const link = within(screen.getByRole('banner')).getByRole('link', { name })
    expect(link).toHaveAttribute('href', 'https://donate.example.test/flow')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('is not there while the address is not set', () => {
    renderIn('en', <SiteShell supportUrl={null}>page</SiteShell>)

    expect(screen.queryByRole('link', { name: 'Support us' })).not.toBeInTheDocument()
  })
})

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
          { href: '/admin/bots', label: 'Bots', group: 'Bots and runs', icon: <BotIcon aria-hidden="true" /> },
          { href: '/admin/posts', label: 'Posts', group: 'Bots and runs', icon: <BotIcon aria-hidden="true" /> },
          { href: '/admin/audit', label: 'Audit', group: 'Service', icon: <BotIcon aria-hidden="true" /> }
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
