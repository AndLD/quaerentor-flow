import { screen, within } from '@testing-library/react'
import { AccountShell } from '../../src/components/shell/account-shell'
import { AreaShell } from '../../src/components/shell/area-shell'
import { SiteShell, type SiteAccess } from '../../src/components/shell/site-shell'
import { AREA_PATH } from '../../src/lib/session/areas'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => Promise.reject(new Error('none')) }))

const account = { email: 'ann@example.com', name: 'Ann Lee', avatarUrl: null, timeZone: 'UTC' }

const SITE: SiteAccess = { botsLibrary: false, socialProject: false, examples: true, signedIn: true, signUpOpen: true }

const NAMES = { uk: 'Бібліотека ботів', en: 'Bots library', ru: 'Библиотека ботов' } as const

describe('the links to the bots library in the headers (task 25.3)', () => {
  it.each(['uk', 'en', 'ru'] as const)(
    'says its name beside the icon, and keeps it for a screen reader and as a tip, in the header of the cabinet and of the admin area, in %s (I-215)',
    (locale) => {
      for (const area of [AREA_PATH.Cabinet, AREA_PATH.Admin]) {
        const { unmount } = renderIn(
          locale,
          <AreaShell area={area} account={account} botsLibrary>
            page
          </AreaShell>
        )

        const link = within(screen.getByRole('banner')).getByRole('link', { name: NAMES[locale] })
        expect(link).toHaveAttribute('href', `/${locale}/bots-library`)
        expect(link).toHaveAttribute('title', NAMES[locale])
        expect(link.textContent).toBe(NAMES[locale])
        // On a phone the words are gone and the icon stays alone, a square as high as its neighbours
        expect(within(link).getByText(NAMES[locale])).toHaveClass('hidden', 'sm:inline')
        expect(link).toHaveClass('size-9')
        unmount()
      }
    }
  )

  it('stands to the left of the language picker and of the menu of the person', () => {
    renderIn(
      'en',
      <AreaShell area={AREA_PATH.Cabinet} account={account} botsLibrary>
        page
      </AreaShell>
    )

    const banner = screen.getByRole('banner')
    const link = within(banner).getByRole('link', { name: 'Bots library' })
    const language = within(banner).getByRole('combobox', { name: 'Language' })
    expect(link.compareDocumentPosition(language) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('is in the header of the website and in that of the account pages with its name', () => {
    const site = renderIn(
      'en',
      <SiteShell supportUrl={null} access={{ ...SITE, botsLibrary: true }}>
        page
      </SiteShell>
    )
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Bots library' })).toHaveAttribute(
      'href',
      '/en/bots-library'
    )
    expect(screen.getByRole('banner')).toHaveTextContent('Bots library')
    site.unmount()

    renderIn('en', <AccountShell botsLibrary>page</AccountShell>)
    const link = within(screen.getByRole('banner')).getByRole('link', { name: 'Bots library' })
    expect(link).toHaveAttribute('href', '/en/bots-library')
    expect(link).toHaveTextContent('Bots library')
  })

  it('is in no header while the page is hidden, and its name is in none of them', () => {
    for (const shell of [
      <SiteShell key="site" supportUrl={null} access={SITE}>
        page
      </SiteShell>,
      <AccountShell key="account">page</AccountShell>,
      <AreaShell key="cabinet" area={AREA_PATH.Cabinet} account={account}>
        page
      </AreaShell>,
      <AreaShell key="admin" area={AREA_PATH.Admin} account={account}>
        page
      </AreaShell>
    ]) {
      const { unmount, container } = renderIn('en', shell)

      expect(screen.queryByTestId('library-link')).not.toBeInTheDocument()
      expect(container.innerHTML).not.toContain('bots-library')
      expect(container.innerHTML).not.toContain('Bots library')
      unmount()
    }
  })
})
