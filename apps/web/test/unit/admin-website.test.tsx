import type { Account, OwnAccess, Permission, SiteContent } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import WebsitePage from '../../src/app/[locale]/admin/website/page'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { messages } from '../../src/i18n/messages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockRefresh = jest.fn<Promise<boolean>, []>()
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('../../src/lib/site/refresh-site-words', () => ({ refreshSiteWords: () => mockRefresh() }))
jest.mock('../../src/lib/avatar/avatar-image', () => ({
  avatarImageOf: () => Promise.resolve('anBlZw=='),
  NotAnImage: class NotAnImage extends Error {}
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/website',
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
const EMPTY: SiteContent = {
  landing: { texts: {}, questions: null, testimonials: null },
  socialProject: { texts: {} },
  changes: { landing: null, socialProject: null, questions: null, testimonials: null }
}
const KEY = 'site/00000000-0000-4000-8000-000000000000.jpg'
const CHANGE = { changedAt: '2026-12-23T10:00:00.000Z', changedBy: null }
const page = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

const show = async (content: SiteContent = EMPTY, locale: 'en' | 'uk' = 'en'): Promise<void> => {
  mockGet.mockResolvedValue({ data: content, response: { status: 200 } })
  renderIn(locale, await WebsitePage({ params: page(locale) }))
}

beforeEach(() => {
  jest.clearAllMocks()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.ContentManage]))
  mockRefresh.mockResolvedValue(true)
})

describe('the page of the words of the website in the admin area (task 14.10)', () => {
  it('is in the sidebar for content.manage and no other permission, and does not exist without it', async () => {
    const website = adminPageAt('/website')
    expect(ADMIN_PAGES).toContain(website)
    expect(isOpenTo(website, [PERMISSION.ContentManage])).toBe(true)
    expect(isOpenTo(website, [PERMISSION.ContentVisibility, PERMISSION.ContentPreview])).toBe(false)

    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    await expect(WebsitePage({ params: page('en') })).rejects.toThrow('NOT_FOUND')
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('shows every group, the texts with the shipped words in both languages and the ones that were set over them, in either language', async () => {
    await show({
      ...EMPTY,
      landing: { ...EMPTY.landing, texts: { 'Landing.how.title': { en: 'How it really works' } } }
    })

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Texts of the website')
    const landing = screen.getByRole('form', { name: 'Texts of the landing page' })
    expect(within(landing).getByLabelText('English', { selector: '[name="Landing.how.title.en"]' })).toHaveValue(
      'How it really works'
    )
    expect(within(landing).getByLabelText('Українська', { selector: '[name="Landing.how.title.uk"]' })).toHaveValue(
      messages.uk.Landing.how.title
    )
    expect(screen.getByRole('form', { name: 'Texts of the social project’s page' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Questions and answers' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Testimonials' })).toBeInTheDocument()
  })

  it('is in Ukrainian for a Ukrainian admin', async () => {
    await show(EMPTY, 'uk')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Тексти сайту')
    expect(screen.getByRole('form', { name: 'Запитання й відповіді' })).toBeInTheDocument()
  })

  it('saves only the texts that differ from the shipped ones, sets a language alone, and ends the server’s copy', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/texts/landing': () => json(CHANGE) })
    await show()
    const form = screen.getByRole('form', { name: 'Texts of the landing page' })

    fireEvent.change(within(form).getByLabelText('English', { selector: '[name="Landing.how.title.en"]' }), {
      target: { value: '  Changed  ' }
    })
    fireEvent.change(within(form).getByLabelText('Українська', { selector: '[name="Landing.how.search.title.uk"]' }), {
      target: { value: 'Змінено' }
    })
    // A blank field is the shipped text
    fireEvent.change(within(form).getByLabelText('English', { selector: '[name="Landing.how.search.title.en"]' }), {
      target: { value: '   ' }
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the texts' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('Saved.')
    expect(asked[0]).toMatchObject({
      method: 'PUT',
      body: { texts: { 'Landing.how.title': { en: 'Changed' }, 'Landing.how.search.title': { uk: 'Змінено' } } }
    })
    expect(mockRefresh).toHaveBeenCalledTimes(1)
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('takes a text back to the shipped one, and saves the group with nothing set', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/texts/landing': () => json(CHANGE) })
    await show({ ...EMPTY, landing: { ...EMPTY.landing, texts: { 'Landing.how.title': { en: 'Mine', uk: 'Моє' } } } })
    const form = screen.getByRole('form', { name: 'Texts of the landing page' })

    const field = within(form).getByLabelText('English', { selector: '[name="Landing.how.title.en"]' })
    const restore = within(field.closest('fieldset') as HTMLElement).getByRole('button', {
      name: 'Back to the shipped text'
    })
    fireEvent.click(restore)
    expect(field).toHaveValue(messages.en.Landing.how.title)
    fireEvent.click(within(form).getByRole('button', { name: 'Save the texts' }))

    await within(form).findByRole('status')
    expect(asked[0]).toMatchObject({ body: { texts: {} } })
  })

  it('refuses a text that is too long with no request, and tells what the API refused', async () => {
    const asked = stubApi({
      'PUT /api/admin/site-content/texts/social-project': () => json({ code: 'validation_failed', message: 'No' }, 400)
    })
    await show()
    const landing = screen.getByRole('form', { name: 'Texts of the landing page' })
    fireEvent.change(within(landing).getByLabelText('English', { selector: '[name="Landing.how.title.en"]' }), {
      target: { value: 'x'.repeat(2001) }
    })
    fireEvent.click(within(landing).getByRole('button', { name: 'Save the texts' }))
    expect(within(landing).getByRole('alert')).toHaveTextContent('at most 2000 characters')
    expect(asked).toHaveLength(0)

    const social = screen.getByRole('form', { name: 'Texts of the social project’s page' })
    fireEvent.change(within(social).getByLabelText('English', { selector: '[name="SocialProject.kicker.en"]' }), {
      target: { value: 'A new kicker' }
    })
    fireEvent.click(within(social).getByRole('button', { name: 'Save the texts' }))
    await waitFor(() => {
      expect(within(social).getByRole('alert')).toBeInTheDocument()
    })
    expect(within(social).queryByRole('status')).not.toBeInTheDocument()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('starts the questions from the shipped list, saves a changed, added, moved and removed list, and brings the shipped one back', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/questions': () => json(CHANGE) })
    await show()
    const form = screen.getByRole('form', { name: 'Questions and answers' })
    expect(within(form).getAllByRole('group')).toHaveLength(5)
    expect(within(form).queryByRole('button', { name: 'Back to the shipped questions' })).not.toBeInTheDocument()

    fireEvent.change(within(form).getByLabelText('Question, English', { selector: '[name="question-0-en"]' }), {
      target: { value: 'What is it really?' }
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Remove question 5' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Move question 2 up' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Add a question' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))
    // The question added is empty
    expect(within(form).getByRole('alert')).toHaveTextContent('must be filled in')
    expect(asked).toHaveLength(0)

    fireEvent.click(within(form).getByRole('button', { name: 'Remove question 5' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('Saved.')
    const body = asked[0]?.body as { entries: { question: { en: string; uk: string } }[] }
    expect(body.entries).toHaveLength(4)
    expect(body.entries.map(({ question }) => question.en)).toEqual([
      messages.en.Landing.questions.cost.question,
      'What is it really?',
      messages.en.Landing.questions.keys.question,
      messages.en.Landing.questions.channels.question
    ])
    expect(mockRefresh).toHaveBeenCalled()
  })

  it('shows the saved questions in place of the shipped ones, and brings the shipped ones back with null', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/questions': () => json(CHANGE) })
    await show({
      ...EMPTY,
      landing: {
        ...EMPTY.landing,
        questions: [{ question: { uk: 'Що?', en: 'What?' }, answer: { uk: 'Це.', en: 'This.' } }]
      }
    })
    const form = screen.getByRole('form', { name: 'Questions and answers' })
    expect(within(form).getAllByRole('group')).toHaveLength(1)

    fireEvent.click(within(form).getByRole('button', { name: 'Back to the shipped questions' }))

    await within(form).findByRole('status')
    expect(asked[0]).toMatchObject({ body: { entries: null } })
    expect(within(form).getAllByRole('group')).toHaveLength(5)
  })

  it('adds a testimonial with a photo that is kept at once, and saves the list with the photo’s key', async () => {
    const asked = stubApi({
      'POST /api/admin/site-content/photos': () => json({ key: KEY }),
      'PUT /api/admin/site-content/testimonials': () => json(CHANGE)
    })
    await show()
    const form = screen.getByRole('form', { name: 'Testimonials' })
    expect(within(form).queryAllByRole('group')).toHaveLength(0)

    fireEvent.click(within(form).getByRole('button', { name: 'Add a testimonial' }))
    for (const [name, value] of [
      ['name-0-uk', 'Ганна'],
      ['name-0-en', 'Hanna'],
      ['text-0-uk', 'Добре'],
      ['text-0-en', 'Good']
    ] as const) {
      fireEvent.change(form.querySelector(`[name="${name}"]`) as Element, { target: { value } })
    }
    fireEvent.change(form.querySelector('[name="photo-0"]') as Element, {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] }
    })
    await waitFor(() => {
      expect(form.querySelector(`img[src="/api/files/${KEY}"]`)).not.toBeNull()
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the testimonials' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('Saved.')
    expect(asked.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'POST /api/admin/site-content/photos',
      'PUT /api/admin/site-content/testimonials'
    ])
    expect(asked[0]?.body).toEqual({ image: 'anBlZw==' })
    expect(asked[1]?.body).toEqual({
      entries: [{ name: { uk: 'Ганна', en: 'Hanna' }, text: { uk: 'Добре', en: 'Good' }, photo: KEY }]
    })
  })

  it('tells when a photo is refused, keeps the testimonial without it, and removes a photo and a testimonial', async () => {
    stubApi({ 'POST /api/admin/site-content/photos': () => json({ code: 'image_refused', message: 'No' }, 422) })
    await show({
      ...EMPTY,
      landing: {
        ...EMPTY.landing,
        testimonials: [{ name: { uk: 'А', en: 'A' }, text: { uk: 'Б', en: 'B' }, photo: KEY }]
      }
    })
    const form = screen.getByRole('form', { name: 'Testimonials' })

    fireEvent.change(form.querySelector('[name="photo-0"]') as Element, {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] }
    })
    expect(await within(form).findByRole('alert')).toHaveTextContent('This picture cannot be used')
    expect(form.querySelector(`img[src="/api/files/${KEY}"]`)).not.toBeNull()

    fireEvent.click(within(form).getByRole('button', { name: 'Remove the photo of testimonial 1' }))
    expect(form.querySelector('img')).toBeNull()
    fireEvent.click(within(form).getByRole('button', { name: 'Remove testimonial 1' }))
    expect(within(form).queryAllByRole('group')).toHaveLength(0)
  })

  it('brings the content file’s testimonials back with null', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/testimonials': () => json(CHANGE) })
    await show({
      ...EMPTY,
      landing: {
        ...EMPTY.landing,
        testimonials: [{ name: { uk: 'А', en: 'A' }, text: { uk: 'Б', en: 'B' }, photo: null }]
      }
    })
    const form = screen.getByRole('form', { name: 'Testimonials' })

    fireEvent.click(within(form).getByRole('button', { name: 'Back to the content file' }))

    await within(form).findByRole('status')
    expect(asked[0]).toMatchObject({ body: { entries: null } })
    expect(within(form).queryAllByRole('group')).toHaveLength(0)
  })
})
