import type { Account, EmailSending, Notification, OwnAccess } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import NoticesPage from '../../src/app/[locale]/admin/notices/page'
import { NotificationBell } from '../../src/components/notifications/notification-bell'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/notices',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const USER = '00000000-0000-4000-8000-0000000000b1'
const ann = { id: USER, email: 'admin@example.com', access: 'active', eraseAt: null } as Account
const access = (permissions: string[]): OwnAccess =>
  ({ roles: [{ id: USER, name: 'keepers' }], permissions, secondFactor: true }) as OwnAccess
const page = (locale = 'en'): Promise<{ locale: string }> => Promise.resolve({ locale })
const SEND = 'POST /api/admin/notices'
const SENDING: EmailSending = {
  alsoByEmail: false,
  reach: 12,
  sentThisMonth: 40,
  provider: 'ses',
  confirmAbove: 100,
  emailsSent: true
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access([PERMISSION.NoticesSend]))
  mockGet.mockImplementation((path: string) =>
    Promise.resolve({ data: path === '/admin/emails/sending' ? SENDING : { users: 12 }, response: { status: 200 } })
  )
})

/** Writes the text of a language: its tab is opened first, since the editor shows one language at a time. */
const writeIn = (name: string, text: string): void => {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }))
  fireEvent.change(screen.getByLabelText(`Text, ${name}`), { target: { value: text } })
}
const write = (uk: string, en: string, ru?: string): void => {
  writeIn('Українська', uk)
  writeIn('English', en)
  if (ru !== undefined) writeIn('Русский', ru)
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
}

describe('the notice to every user in the admin area', () => {
  it('previews the text of both languages with the people it reaches, and sends only once it is confirmed', async () => {
    const asked = stubApi({ [SEND]: () => json({ users: 12 }) })
    renderIn('en', await NoticesPage({ params: page() }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Notice')

    write('  Завтра технічні роботи ', 'Maintenance tomorrow')

    expect(await screen.findByText(/It reaches 12 people/)).toBeInTheDocument()
    expect(screen.getByText('Завтра технічні роботи')).toBeInTheDocument()
    expect(screen.getByText('Maintenance tomorrow')).toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Send to 12 people' }))

    expect(await screen.findByRole('status')).toHaveTextContent('The notice was handed to 12 people.')
    expect(asked).toHaveLength(1)
    expect(asked[0]?.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
      uk: 'Завтра технічні роботи',
      en: 'Maintenance tomorrow',
      alsoByEmail: false
    })
  })

  it('shows the box "Also by email" from the switch, with the people and the month’s emails, and sends it with the notice (I-253)', async () => {
    const asked = stubApi({ [SEND]: () => json({ users: 12 }) })
    renderIn('en', await NoticesPage({ params: page() }))

    write('Завтра технічні роботи', 'Maintenance tomorrow')

    const box = await screen.findByRole('checkbox', { name: 'Also by email' })
    expect(box).not.toBeChecked()
    expect(screen.getByText(/up to 12 people/)).toBeInTheDocument()
    expect(screen.getByText(/40 emails were given to ses/)).toBeInTheDocument()
    expect(screen.getByText(/no email is sent for this/)).toBeInTheDocument()
    fireEvent.click(box)
    expect(screen.getByText(/each person who has not switched it off/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send to 12 people' }))

    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect((asked[0]?.body as { alsoByEmail?: boolean }).alsoByEmail).toBe(true)
  })

  it('asks once more when the emails would be more than a hundred, and says when the service sends none', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path === '/admin/emails/sending' ? { ...SENDING, alsoByEmail: true, reach: 300 } : { users: 300 },
        response: { status: 200 }
      })
    )
    const asked = stubApi({ [SEND]: () => json({ users: 300 }) })
    renderIn('en', await NoticesPage({ params: page() }))
    write('Завтра технічні роботи', 'Maintenance tomorrow')

    const send = await screen.findByRole('button', { name: 'Send to 300 people' })
    expect(send).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'I confirm that 300 emails may go out' }))
    expect(send).toBeEnabled()
    fireEvent.click(send)

    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect((asked[0]?.body as { alsoByEmail?: boolean }).alsoByEmail).toBe(true)
  })

  it('says that no email goes out while the service only logs them', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path === '/admin/emails/sending' ? { ...SENDING, emailsSent: false } : { users: 12 },
        response: { status: 200 }
      })
    )
    stubApi({})
    renderIn('en', await NoticesPage({ params: page() }))
    write('Завтра технічні роботи', 'Maintenance tomorrow')

    expect(await screen.findByText(/does not send emails yet/)).toBeInTheDocument()
  })

  it('sends the Russian text too when it is written, and previews it', async () => {
    const asked = stubApi({ [SEND]: () => json({ users: 12 }) })
    renderIn('en', await NoticesPage({ params: page() }))

    write('Завтра технічні роботи', 'Maintenance tomorrow', ' Завтра технические работы ')

    expect(await screen.findByText('Завтра технические работы')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send to 12 people' }))

    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
      uk: 'Завтра технічні роботи',
      en: 'Maintenance tomorrow',
      ru: 'Завтра технические работы',
      alsoByEmail: false
    })
  })

  it('asks for both texts and for no more than the longest, and goes back to edit what it previewed', async () => {
    stubApi({})
    renderIn('en', await NoticesPage({ params: page() }))

    write('Лише це', '')
    expect(screen.getByText('Write the text, up to 500 characters.')).toBeInTheDocument()
    expect(screen.queryByText(/It reaches/)).not.toBeInTheDocument()

    write('Лише це', 'x'.repeat(501))
    expect(screen.getByText('Write the text, up to 500 characters.')).toBeInTheDocument()

    write('Лише це', 'And this', 'x'.repeat(501))
    expect(screen.getByText('Write the text, up to 500 characters.')).toBeInTheDocument()
    expect(screen.queryByText(/It reaches/)).not.toBeInTheDocument()

    write('Лише це', 'And this', '')
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('tab', { name: /^English/ }))
    expect(screen.getByLabelText('Text, English')).toHaveValue('And this')
  })

  it('sends the same notice under the same id when it is sent again after a failure', async () => {
    const answers = [refusal('permission_missing', 403), json({ users: 12 })]
    const asked = stubApi({ [SEND]: () => answers.shift() ?? json({}) })
    renderIn('en', await NoticesPage({ params: page() }))
    write('Привіт', 'Hello')

    fireEvent.click(await screen.findByRole('button', { name: 'Send to 12 people' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send to 12 people' }))
    await screen.findByRole('status')

    expect(asked).toHaveLength(2)
    expect((asked[0]?.body as { id: string }).id).toBe((asked[1]?.body as { id: string }).id)
    fireEvent.click(screen.getByRole('button', { name: 'Write another' }))
    fireEvent.click(screen.getByRole('tab', { name: /^English/ }))
    expect(screen.getByLabelText('Text, English')).toHaveValue('')
  })

  it('is in the language of the admin, and closed to an admin without the permission', async () => {
    stubApi({})
    renderIn('uk', await NoticesPage({ params: page('uk') }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Повідомлення')
    expect(screen.getByRole('tablist', { name: 'Мова текстів' })).toBeInTheDocument()
    expect(screen.getByLabelText('Текст, Українська')).toBeInTheDocument()

    mockAccess.mockResolvedValue(access([PERMISSION.EmailsView]))
    await expect(NoticesPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })
})

describe('a notice in the bell', () => {
  const notice: Notification = {
    id: '018f0000-0000-7000-8000-000000000001',
    kind: 'service.notice',
    params: { uk: 'Завтра технічні роботи', en: 'Maintenance tomorrow' },
    at: '2026-12-21T10:00:00.000Z',
    readAt: null
  }

  it.each([
    ['en', 'A notice from the service', 'Maintenance tomorrow'],
    ['uk', 'Повідомлення від сервісу', 'Завтра технічні роботи']
  ] as const)('says its text in the language of the person, in %s', async (locale, title, text) => {
    stubApi({ 'POST /api/notifications/search': () => json({ items: [notice], unread: 1, next: null }) })
    renderIn(locale, <NotificationBell timeZone="UTC" />)
    await waitFor(() => {
      expect(screen.getAllByRole('button')[0]).toHaveTextContent('1')
    })
    fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

    expect(within(screen.getByRole('dialog')).getByRole('listitem')).toHaveTextContent(`${title}${text}`)
  })
})
