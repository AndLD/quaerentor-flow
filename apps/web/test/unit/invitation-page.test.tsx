import { screen } from '@testing-library/react'
import { isValidElement, type ReactElement } from 'react'
import { EndedInvitationCard, InvitationCard } from '../../src/components/readers/invitation-card'
import { InvitationOpener, OPENED_KEY } from '../../src/components/readers/invitation-opener'
import { UnlessInvitation } from '../../src/components/site/unless-invitation'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { isMeasuredPath } from '../../src/lib/analytics/events'
import { INVITE_PATH, invitePathOf, isInvitePath } from '../../src/lib/readers/invite-path'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const CODE = 'A'.repeat(43)
const TELEGRAM = `https://t.me/flow_bot?start=${CODE}`

let mockPath = '/uk/invite/x'
const mockAssign = jest.fn<undefined, [string]>()
const mockRedirect = jest.fn<never, [string]>((to) => {
  throw new Error(`redirected to ${to}`)
})

jest.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  redirect: (to: string) => mockRedirect(to),
  notFound: () => {
    throw new Error('not found')
  }
}))
jest.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }))

describe('the address of the page of an invitation (task 27.5)', () => {
  it('is the folder under every language of the website', () => {
    for (const locale of LOCALES) expect(isInvitePath(invitePathOf(locale, CODE))).toBe(true)
    expect(invitePathOf('uk', CODE)).toBe(`/uk${INVITE_PATH}/${CODE}`)
  })

  it.each(['', '/uk', '/uk/invitations/x', '/invite/x', '/xx/invite/x', '/uk/app/invite/x', '/en/plans'])(
    'is not %s',
    (path) => {
      expect(isInvitePath(path)).toBe(false)
    }
  )

  it('is never measured, for it holds a secret', () => {
    expect(isMeasuredPath(`/en${INVITE_PATH}/${CODE}`)).toBe(false)
    expect(isMeasuredPath('/en/plans')).toBe(true)
  })

  it('leaves out of the page what every other page has: its footer', () => {
    mockPath = `/uk${INVITE_PATH}/${CODE}`
    const { container, rerender } = renderIn('uk', <UnlessInvitation>footer</UnlessInvitation>)
    expect(container).toBeEmptyDOMElement()
    mockPath = '/uk/plans'
    rerender(<UnlessInvitation>footer</UnlessInvitation>)
    expect(container).toHaveTextContent('footer')
  })
})

describe('the page of a link that works', () => {
  // The page opens Telegram by itself, which a page of a test cannot do: the tab is taken to have opened it
  beforeEach(() => {
    window.sessionStorage.setItem(OPENED_KEY, TELEGRAM)
  })

  it.each(LOCALES)('has the logo, the one line, one button, and the policy, in %s', (locale) => {
    renderIn(locale, <InvitationCard locale={locale} telegramUrl={TELEGRAM} botName="Energy news" />)
    const t = messages[locale]
    expect(screen.getByRole('img', { name: t.Common.appName })).toBeVisible()
    // The French text has no-break spaces inside its quotes, which the default matcher would read as plain ones in the page and not in the text
    expect(
      screen.getByText(t.Invite.bot.replace('{name}', 'Energy news'), { normalizer: (text) => text })
    ).toBeVisible()
    const button = screen.getByRole('link', { name: t.Invite.open })
    expect(button).toHaveAttribute('href', TELEGRAM)
    expect(button).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(screen.getByRole('link', { name: t.Legal.links.privacy })).toHaveAttribute('href', `/${locale}/privacy`)
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('contentinfo')).toBeNull()
  })

  it('says what will come where the link is for the service, with no name', () => {
    renderIn('en', <InvitationCard locale="en" telegramUrl={TELEGRAM} botName={undefined} />)
    expect(screen.getByText(messages.en.Invite.service)).toBeVisible()
  })

  it('has the QR code of the address, which only a computer shows', () => {
    const { container } = renderIn('en', <InvitationCard locale="en" telegramUrl={TELEGRAM} botName={undefined} />)
    const code = screen.getByRole('img', { name: messages.en.Invite.qr })
    expect(code.parentElement?.className).toContain('pointer:fine')
    expect(container.querySelectorAll('svg[role="img"]')).toHaveLength(1)
  })
})

describe('the page of a link that does not work', () => {
  it('shows one line and nothing to press', () => {
    renderIn('uk', <EndedInvitationCard busy={false} />)
    expect(screen.getByText(messages.uk.Invite.gone)).toBeVisible()
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('asks to wait where the address asks too often', () => {
    renderIn('en', <EndedInvitationCard busy />)
    expect(screen.getByText(messages.en.Invite.busy)).toBeVisible()
  })
})

describe('the opening of Telegram by itself', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  it('opens the plain address of Telegram, once, and not again when the page is shown again', () => {
    const first = renderIn('en', <InvitationOpener telegramUrl={TELEGRAM} go={mockAssign} />)
    expect(mockAssign).toHaveBeenCalledWith(TELEGRAM)
    first.unmount()
    renderIn('en', <InvitationOpener telegramUrl={TELEGRAM} go={mockAssign} />)
    expect(mockAssign).toHaveBeenCalledTimes(1)
  })

  it('leaves by the browser’s own way unless told another: it asks for the address of Telegram', () => {
    const complaint = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    renderIn('en', <InvitationOpener telegramUrl={TELEGRAM} />)
    // The page of a test cannot leave: its navigation is "not implemented", which says that it was asked for
    expect(String(complaint.mock.calls[0]?.[0])).toContain('navigation')
    complaint.mockRestore()
  })

  it('opens another link, in the same tab, once more', () => {
    renderIn('en', <InvitationOpener telegramUrl={TELEGRAM} go={mockAssign} />)
    renderIn('en', <InvitationOpener telegramUrl={`${TELEGRAM}b`} go={mockAssign} />)
    expect(mockAssign).toHaveBeenCalledTimes(2)
  })

  it('opens nothing where the tab keeps nothing: the button is there', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    renderIn('en', <InvitationOpener telegramUrl={TELEGRAM} go={mockAssign} />)
    expect(mockAssign).not.toHaveBeenCalled()
    jest.restoreAllMocks()
  })

  it('is the plain address of Telegram, not that of its app, which ends in an error where there is none', () => {
    renderIn('en', <InvitationOpener telegramUrl={TELEGRAM} go={mockAssign} />)
    expect(mockAssign.mock.calls[0]?.[0]).toMatch(/^https:\/\/t\.me\//u)
  })
})

describe('what the page does with a code', () => {
  const link = { language: 'uk', botName: 'Energy', telegramUrl: TELEGRAM }
  let asked: ReturnType<typeof stubApi>

  const open = async (status: number, body: unknown, locale = 'uk'): Promise<ReactElement> => {
    asked = stubApi({ 'POST /api/reader-invitations/open': () => json(body, status) })
    const { default: Page } = await import('../../src/app/[locale]/invite/[code]/page')
    const page = await Page({ params: Promise.resolve({ locale, code: CODE }) })
    if (!isValidElement(page)) throw new Error('no page')
    return page
  }

  it('shows the link’s page when the address has its language, and asks with the code in the body', async () => {
    const page = await open(200, link)
    expect((page.props as { botName: string }).botName).toBe('Energy')
    expect(asked[0]?.body).toEqual({ code: CODE })
    expect(asked[0]?.path).not.toContain(CODE)
  })

  it('is not found at an address of a language that the website does not have', async () => {
    await expect(open(200, link, 'xx')).rejects.toThrow('not found')
  })

  it('goes to the link’s language where the address has another, so that the page is in it', async () => {
    await expect(open(200, link, 'en')).rejects.toThrow(`redirected to /uk${INVITE_PATH}/${CODE}`)
  })

  it('shows the same line for a code that does not work, whatever the reason, in the language of the address', async () => {
    const unknown = await open(404, { code: 'not_found', message: 'no' }, 'en')
    const malformed = await open(400, { code: 'validation', message: 'no' }, 'en')
    expect(unknown.props).toEqual({ busy: false })
    expect(malformed.props).toEqual({ busy: false })
  })

  it('tells an address that asks too often to wait', async () => {
    expect((await open(429, { code: 'too_many_attempts', message: 'wait' })).props).toEqual({ busy: true })
  })

  it('fails for the error page where the API is broken, and does not say the link is gone', async () => {
    await expect(open(500, { code: 'x', message: 'x' })).rejects.toThrow('500')
  })

  it('is not listed by a search engine, and sends no address along', async () => {
    const { generateMetadata } = await import('../../src/app/[locale]/invite/[code]/page')
    expect(generateMetadata()).toMatchObject({ robots: { index: false, follow: false }, referrer: 'no-referrer' })
  })
})
