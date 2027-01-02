import type { Account, LegalAdmin, LegalDocument, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import LegalPage from '../../src/app/[locale]/admin/legal/page'
import { LegalPanel } from '../../src/components/admin/legal/legal-panel'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { firstLegalView } from '../../src/lib/legal/legal-content'
import { bodyToMarkup, markupToBody } from '../../src/lib/legal/legal-markup'
import { json, refusal, stubApi } from './api-stub'
import type { Locale } from '../../src/i18n/locales'
import { renderIn } from './render'

const firstViewOf = (document: LegalDocument, locale: Locale): ReturnType<typeof firstLegalView> =>
  firstLegalView(document, locale)

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('../../src/lib/legal/read-legal', () => ({
  readLegalAcceptance: () => Promise.resolve(null),
  readLegalPage: (document: LegalDocument, locale: Locale) => Promise.resolve(firstViewOf(document, locale)),
  // The first version's content files: Ukrainian, English and Russian have a text of their own, the new languages none yet
  readLegalTextsInForce: (document: LegalDocument) =>
    Promise.resolve({
      uk: firstViewOf(document, 'uk').text,
      en: firstViewOf(document, 'en').text,
      ru: firstViewOf(document, 'ru').text
    })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/legal',
  useRouter: () => mockRouter,
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const admin = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: '00000000-0000-4000-8000-000000000001', name: 'editors' }],
  permissions: [...permissions],
  secondFactor: true
})
const SUMMARY = { uk: 'Додано розділ про платежі', en: 'A section on payments was added' }
const legal: LegalAdmin = {
  activeUsers: 10,
  documents: [
    {
      document: 'terms',
      accepted: true,
      versions: [
        {
          version: '2027-01-10',
          effectiveAt: '2027-01-10T08:00:00.000Z',
          publishedAt: '2026-12-24T08:00:00.000Z',
          summary: SUMMARY,
          status: 'scheduled',
          acceptedBy: 0
        },
        {
          version: '2026-12-22',
          effectiveAt: '2026-12-22T00:00:00.000Z',
          publishedAt: null,
          summary: null,
          status: 'in_force',
          acceptedBy: 7
        }
      ]
    },
    {
      document: 'privacy',
      accepted: true,
      versions: [
        {
          version: '2026-12-23',
          effectiveAt: '2026-12-23T00:00:00.000Z',
          publishedAt: null,
          summary: null,
          status: 'in_force',
          acceptedBy: 3
        }
      ]
    },
    {
      document: 'cookies',
      accepted: false,
      versions: [
        {
          version: '2026-12-23',
          effectiveAt: '2026-12-23T00:00:00.000Z',
          publishedAt: null,
          summary: null,
          status: 'in_force',
          acceptedBy: 0
        }
      ]
    }
  ]
}
const SENDING = {
  alsoByEmail: false,
  reach: 10,
  sentThisMonth: 3,
  provider: 'ses',
  confirmAbove: 100,
  emailsSent: true
}
const page = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })
const show = async (locale: 'en' | 'uk' = 'en'): Promise<void> => {
  renderIn(locale, await LegalPage({ params: page(locale) }))
}
const card = (name: string): HTMLElement => screen.getByRole('region', { name })
/** Opens the tab of a language in the editor, by the language's own name. */
const openTab = (form: HTMLElement, name: string): void => {
  fireEvent.click(within(form).getByRole('tab', { name: new RegExp(`^${name}`) }))
}

beforeEach(() => {
  jest.clearAllMocks()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.LegalManage]))
  mockGet.mockImplementation((path: string) =>
    Promise.resolve({ data: path === '/admin/emails/sending' ? SENDING : legal, response: { status: 200 } })
  )
})

describe('the page of the legal pages in the admin area (task 14.11)', () => {
  it('is in the sidebar for legal.manage and no other permission', () => {
    const legalPage = adminPageAt('/legal')
    expect(ADMIN_PAGES).toContain(legalPage)
    expect(isOpenTo(legalPage, [PERMISSION.LegalManage])).toBe(true)
    expect(isOpenTo(legalPage, [PERMISSION.DefaultsManage, PERMISSION.ContentManage])).toBe(false)
  })

  it('does not exist without the permission, and asks the API for nothing', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView]))

    await expect(LegalPage({ params: page('en') })).rejects.toThrow('NOT_FOUND')
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('lists the versions of each page with their status, what they changed and who accepted them', async () => {
    await show()

    const terms = card('Terms of use')
    const [scheduled, inForce] = within(terms).getAllByRole('listitem')
    expect(scheduled).toHaveTextContent('Version 2027-01-10')
    expect(scheduled).toHaveTextContent('Waits to take effect')
    expect(scheduled).toHaveTextContent('Takes effect')
    expect(scheduled).toHaveTextContent('A section on payments was added')
    expect(inForce).toHaveTextContent('In force')
    expect(inForce).toHaveTextContent('The first version, from the website’s files.')
    expect(inForce).toHaveTextContent('7 of 10 active users accepted it.')
    expect(within(card('Cookie notice')).queryByText(/active users accepted it/)).not.toBeInTheDocument()
  })

  it('shows the summaries in the language of the page', async () => {
    await show('uk')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Юридичні сторінки')
    expect(within(card('Умови користування')).getAllByRole('listitem')[0]).toHaveTextContent(
      'Додано розділ про платежі'
    )
  })

  it('cancels a version that waits, after a confirmation, and cannot cancel one in force', async () => {
    const asked = stubApi({ 'DELETE /api/admin/legal/terms/2027-01-10': () => json({ cancelled: true }) })
    await show()
    const terms = card('Terms of use')
    expect(within(terms).getAllByRole('button', { name: 'Cancel this version' })).toHaveLength(1)

    fireEvent.click(within(terms).getByRole('button', { name: 'Cancel this version' }))
    expect(asked).toHaveLength(0)
    fireEvent.click(within(terms).getByRole('button', { name: 'Cancel the version' }))

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalled()
    })
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/admin/legal/terms/2027-01-10', body: undefined }])
  })

  it('opens the editor with the text in force in each language that has its own, and publishes a new version after a confirmation', async () => {
    const asked = stubApi({
      'POST /api/admin/legal/privacy': () =>
        json({ document: 'privacy', version: '2026-12-24', effectiveAt: '2026-12-24T09:00:00.000Z' })
    })
    await show()
    const privacy = card('Privacy policy')
    fireEvent.click(within(privacy).getByRole('button', { name: 'Write a new version' }))
    const form = within(privacy).getByRole('form', { name: 'A new version' })
    const first = firstLegalView('privacy', 'en').text

    openTab(form, 'English')
    expect(within(form).getByLabelText('Title')).toHaveValue(first.title)
    expect(within(form).getByLabelText<HTMLTextAreaElement>('Sections').value.startsWith('## ')).toBe(true)

    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Privacy policy, revised' } })
    fireEvent.change(within(form).getByLabelText('What changed, in English'), { target: { value: 'Changed' } })
    openTab(form, 'Українська')
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Змінено' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    expect(asked).toHaveLength(0)
    expect(within(form).getByText(/asks every one of the 10 active users/)).toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Version 2026-12-24 is published.')
    const body = asked[0]?.body as {
      texts: { en: { title: string; sections: unknown[] } }
      summary: unknown
      effectiveAt?: string
    }
    expect(body.texts.en.title).toBe('Privacy policy, revised')
    expect(body.texts.en.sections).toHaveLength(first.sections.length)
    // The Russian text of the first version is kept in the new one, and a language with none is left out, never sent empty
    expect(Object.keys(body.texts)).toEqual(['uk', 'en', 'ru'])
    expect(body.summary).toEqual({ uk: 'Змінено', en: 'Changed' })
    expect(body.effectiveAt).toBeUndefined()
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('shows the box "Also by email" filled in from the switch, and sends what it shows with the version (I-253)', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path === '/admin/emails/sending' ? { ...SENDING, alsoByEmail: true } : legal,
        response: { status: 200 }
      })
    )
    const asked = stubApi({
      'POST /api/admin/legal/privacy': () =>
        json({ document: 'privacy', version: '2026-12-24', effectiveAt: '2026-12-24T09:00:00.000Z' })
    })
    await show()
    const privacy = card('Privacy policy')
    fireEvent.click(within(privacy).getByRole('button', { name: 'Write a new version' }))
    const form = within(privacy).getByRole('form', { name: 'A new version' })
    openTab(form, 'English')
    fireEvent.change(within(form).getByLabelText('What changed, in English'), { target: { value: 'Changed' } })
    openTab(form, 'Українська')
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Змінено' } })

    const box = within(form).getByRole('checkbox', { name: 'Also by email' })
    expect(box).toBeChecked()
    expect(within(form).getByText(/up to 10 people/)).toBeInTheDocument()
    fireEvent.click(box)
    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    await screen.findByRole('status')
    expect((asked[0]?.body as { alsoByEmail?: boolean }).alsoByEmail).toBe(false)
  })

  it('asks once more before more than a hundred emails go out, and not for a version that sends none', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path === '/admin/emails/sending' ? { ...SENDING, alsoByEmail: true, reach: 250 } : legal,
        response: { status: 200 }
      })
    )
    const asked = stubApi({
      'POST /api/admin/legal/privacy': () =>
        json({ document: 'privacy', version: '2026-12-24', effectiveAt: '2026-12-24T09:00:00.000Z' })
    })
    await show()
    const privacy = card('Privacy policy')
    fireEvent.click(within(privacy).getByRole('button', { name: 'Write a new version' }))
    const form = within(privacy).getByRole('form', { name: 'A new version' })
    openTab(form, 'English')
    fireEvent.change(within(form).getByLabelText('What changed, in English'), { target: { value: 'Changed' } })
    openTab(form, 'Українська')
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Змінено' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))

    expect(within(form).getByRole('button', { name: 'Yes, publish it' })).toBeDisabled()
    fireEvent.click(within(form).getByRole('checkbox', { name: 'I confirm that 250 emails may go out' }))
    expect(within(form).getByRole('button', { name: 'Yes, publish it' })).toBeEnabled()
    // Clearing the box takes the question away
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Also by email' }))
    expect(within(form).queryByRole('checkbox', { name: /I confirm that/ })).not.toBeInTheDocument()
    expect(within(form).getByRole('button', { name: 'Yes, publish it' })).toBeEnabled()
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    await screen.findByRole('status')
    expect((asked[0]?.body as { alsoByEmail?: boolean }).alsoByEmail).toBe(false)
  })

  it('sends the time a version takes effect, and tells why the API refused it', async () => {
    const asked = stubApi({ 'POST /api/admin/legal/terms': () => refusal('legal_version_not_newer', 409) })
    await show()
    const terms = card('Terms of use')
    fireEvent.click(within(terms).getByRole('button', { name: 'Write a new version' }))
    const form = within(terms).getByRole('form', { name: 'A new version' })
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Змінено' } })
    openTab(form, 'English')
    fireEvent.change(within(form).getByLabelText('What changed, in English'), { target: { value: 'Changed' } })
    fireEvent.change(within(form).getByLabelText('Takes effect'), { target: { value: '2027-01-01T10:00' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('must take effect after the newest version')
    expect((asked[0]?.body as { effectiveAt: string }).effectiveAt).toBe(new Date('2027-01-01T10:00').toISOString())
  })

  it('closes the editor without sending anything, and keeps a form that is submitted by the keyboard from reloading the page', async () => {
    const asked = stubApi({})
    await show()
    const privacy = card('Privacy policy')
    fireEvent.click(within(privacy).getByRole('button', { name: 'Write a new version' }))
    const form = within(privacy).getByRole('form', { name: 'A new version' })

    expect(fireEvent.submit(form)).toBe(false)
    fireEvent.click(within(form).getByRole('button', { name: 'Close the editor' }))

    expect(within(privacy).queryByRole('form', { name: 'A new version' })).not.toBeInTheDocument()
    expect(within(privacy).getByRole('button', { name: 'Write a new version' })).toBeInTheDocument()
    expect(asked).toHaveLength(0)
  })

  it('opens an empty editor for a page whose text in force it was not given, and takes a lead written in it', () => {
    renderIn('en', <LegalPanel legal={legal} inForce={[]} timeZone="Europe/Kyiv" />)
    const terms = card('Terms of use')
    fireEvent.click(within(terms).getByRole('button', { name: 'Write a new version' }))
    const form = within(terms).getByRole('form', { name: 'A new version' })

    expect(within(form).getByLabelText('Title')).toHaveValue('')
    const lead = within(form).getByLabelText('Lead')
    fireEvent.change(lead, { target: { value: 'A lead' } })
    expect(lead).toHaveValue('A lead')
  })

  it('refuses a text it cannot read and a summary left empty, with no request', async () => {
    const asked = stubApi({})
    await show()
    const cookies = card('Cookie notice')
    fireEvent.click(within(cookies).getByRole('button', { name: 'Write a new version' }))
    const form = within(cookies).getByRole('form', { name: 'A new version' })

    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    expect(within(form).getByText(/Publishing tells every user/)).toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))
    await waitFor(() => {
      expect(within(form).getByRole('alert')).toHaveTextContent('Check the texts and the summaries')
    })

    fireEvent.change(within(form).getByLabelText('Sections'), { target: { value: 'no heading here' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('must begin with a “## ” heading')
    expect(asked).toHaveLength(0)
  })
})

describe('the body of a legal text as lines', () => {
  const sections = [
    { heading: '1. One', paragraphs: ['First.', 'Second.'], items: ['a', 'b'] },
    { heading: '2. Two', paragraphs: ['Only.'] },
    { heading: '3. Three', items: ['x'] }
  ]

  it('writes sections, paragraphs and items, and reads them back', () => {
    const markup = bodyToMarkup(sections)

    expect(markup).toBe('## 1. One\n\nFirst.\n\nSecond.\n\n- a\n- b\n\n## 2. Two\n\nOnly.\n\n## 3. Three\n\n- x')
    expect(markupToBody(markup)).toEqual(sections)
  })

  it('joins the lines of a paragraph, and keeps the paragraphs of a section before its list whatever the order', () => {
    expect(markupToBody('## H\n- a\nline one\nline two\n\nafter')).toEqual([
      { heading: 'H', paragraphs: ['line one line two', 'after'], items: ['a'] }
    ])
  })

  it('refuses text before the first heading, and a body with no section', () => {
    expect(markupToBody('text\n## H')).toBeNull()
    expect(markupToBody('  \n')).toBeNull()
  })

  it('reads the first versions of the pages as they are written', () => {
    for (const document of ['terms', 'privacy', 'cookies'] as const) {
      const { sections: first } = firstLegalView(document, 'en').text
      expect(markupToBody(bodyToMarkup(first))).toEqual(first)
    }
  })
})
