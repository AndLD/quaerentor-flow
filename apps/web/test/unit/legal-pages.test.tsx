import { LEGAL_DOCUMENT, LEGAL_VERSIONS, type LegalText } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { AcceptTermsForm } from '../../src/components/account/accept-terms-form'
import { SignUpForm } from '../../src/components/account/sign-up-form'
import { LegalFooter } from '../../src/components/legal/legal-footer'
import { LegalPage } from '../../src/components/legal/legal-page'
import { firstLegalView } from '../../src/lib/legal/legal-content'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/terms', useRouter: () => mockRouter }))

/** The props of a legal page: the text of the first version, and its version. */
const pageOf = (
  document: Parameters<typeof firstLegalView>[0],
  locale: Parameters<typeof firstLegalView>[1]
): { content: LegalText; version: string } => {
  const view = firstLegalView(document, locale)
  return { content: view.text, version: view.version }
}

const OWNER = { name: 'Test Owner', address: '1 Test Street, Test City', email: 'owner@example.test' }

beforeEach(() => {
  mockRouter.replace.mockClear()
  window.sessionStorage.clear()
})

describe('a legal page', () => {
  it.each([
    ['en', 'Terms of use', 'Version of 2027-01-01', 'Who answers for the service'],
    ['uk', 'Умови користування', 'Версія від 2027-01-01', 'Хто відповідає за сервіс']
  ] as const)('shows in %s the owner the deployment names, the version and the text', (locale, title, version, who) => {
    renderIn(locale, <LegalPage {...pageOf(LEGAL_DOCUMENT.Terms, locale)} owner={OWNER} />)

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.getByText(version)).toBeInTheDocument()
    expect(screen.getByText(who)).toBeInTheDocument()
    expect(screen.getByText('Test Owner')).toBeInTheDocument()
    expect(screen.getByText('1 Test Street, Test City')).toBeInTheDocument()
    expect(screen.getByText(locale === 'en' ? 'Address' : 'Адреса')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'owner@example.test' })).toHaveAttribute(
      'href',
      'mailto:owner@example.test'
    )
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(5)
  })

  it('leaves out the postal address when the deployment sets none', () => {
    renderIn('en', <LegalPage {...pageOf(LEGAL_DOCUMENT.Terms, 'en')} owner={{ ...OWNER, address: null }} />)

    expect(screen.getByText('Test Owner')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'owner@example.test' })).toBeInTheDocument()
    expect(screen.queryByText('Address')).not.toBeInTheDocument()
  })

  it('says that the service is not open yet, and names no one, while the owner is not named', () => {
    renderIn('en', <LegalPage {...pageOf(LEGAL_DOCUMENT.Privacy, 'en')} owner={null} />)

    expect(screen.getByRole('status')).toHaveTextContent('The service is not open yet')
    expect(screen.queryByText('Who answers for the service')).not.toBeInTheDocument()
    expect(screen.queryByText(/draft written for the owner|lawyer/i)).not.toBeInTheDocument()
  })
})

describe('the footer of every page', () => {
  it.each([
    ['en', 'Terms of use', 'Privacy policy', '/en'],
    ['uk', 'Умови користування', 'Політика конфіденційності', '/uk']
  ] as const)('links in %s the terms of use and the privacy policy', (locale, terms, privacy, prefix) => {
    renderIn(locale, <LegalFooter supportUrl={null} />)

    expect(screen.getByRole('link', { name: terms })).toHaveAttribute('href', `${prefix}/terms`)
    expect(screen.getByRole('link', { name: privacy })).toHaveAttribute('href', `${prefix}/privacy`)
  })
})

describe('the "Support us" link of the footer (task 14.8)', () => {
  it.each([
    ['en', 'Support us'],
    ['uk', 'Підтримати нас']
  ] as const)('is the last link of the footer in %s once its address is set', (locale, name) => {
    renderIn(locale, <LegalFooter supportUrl="https://donate.example.test/flow" />)

    const links = within(screen.getByRole('contentinfo')).getAllByRole('link')
    expect(links.at(-1)).toHaveAccessibleName(name)
    expect(links.at(-1)).toHaveAttribute('href', 'https://donate.example.test/flow')
    expect(links.at(-1)).toHaveAttribute('target', '_blank')
  })

  it('is not there while the address is not set', () => {
    renderIn('en', <LegalFooter supportUrl={null} />)

    expect(screen.queryByRole('link', { name: 'Support us' })).not.toBeInTheDocument()
  })
})

describe('the terms at the sign-up', () => {
  it('link the two texts in the words of the box that accepts them, in a new tab', () => {
    renderIn('en', <SignUpForm />)

    expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/en/terms')
    expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: 'privacy policy' })).toHaveAttribute('href', '/en/privacy')
  })
})

describe('the page where a user accepts the versions in force', () => {
  const acceptance = { accepted: true, published: true, versions: LEGAL_VERSIONS }

  it('sends the acceptance only once the box is ticked, and goes on to where the person was going', async () => {
    const asked = stubApi({ 'POST /api/account/legal': () => json(acceptance) })
    renderIn('en', <AcceptTermsForm next="/app/keys" />)

    fireEvent.click(screen.getByRole('button', { name: 'Accept and go on' }))
    expect(screen.getByRole('checkbox')).toHaveAccessibleDescription('Accept the terms and the policy to continue')
    expect(asked).toHaveLength(0)

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Accept and go on' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/app/keys')
    })
    expect(asked).toEqual([{ method: 'POST', path: '/api/account/legal', body: undefined }])
  })

  it('tells a refusal, and stays', async () => {
    stubApi({ 'POST /api/account/legal': () => refusal('legal_not_published', 403) })
    renderIn('uk', <AcceptTermsForm next={null} />)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Прийняти й іти далі' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Реєстрацію зараз закрито')
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  it('goes to the cabinet, in the page’s language, when no page is named', async () => {
    stubApi({ 'POST /api/account/legal': () => json(acceptance) })
    renderIn('uk', <AcceptTermsForm next={null} />)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Прийняти й іти далі' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/uk/app')
    })
  })
})
