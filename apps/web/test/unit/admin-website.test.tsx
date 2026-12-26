import type { Account, AdminIntroVideos, OwnAccess, Permission, SiteContent, SiteQuestion } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { textsToSend } from '../../src/components/admin/website/texts-editor'
import WebsitePage from '../../src/app/[locale]/admin/website/page'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { LOCALE_NAMES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

/**
 * The field of a language in an editor: the editor shows one language at a time, so the tab of the language named at the end of the field's name
 * (`Landing.how.title.en`, `question-0-en`) is opened first.
 */
function fieldOf(form: HTMLElement, name: string): HTMLInputElement & HTMLTextAreaElement {
  const language = /[.-](uk|en|ru|fr|de|pl)$/.exec(name)?.[1] as keyof typeof LOCALE_NAMES
  fireEvent.click(within(form).getByRole('tab', { name: new RegExp(`^${LOCALE_NAMES[language]}`) }))
  return form.querySelector(`[name="${name}"]`) as HTMLInputElement & HTMLTextAreaElement
}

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
const mockImage = jest.fn<Promise<string>, []>()
jest.mock('../../src/lib/avatar/avatar-image', () => ({
  avatarImageOf: () => mockImage(),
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
  landing: { texts: {}, questions: null, testimonials: null, samplesHidden: [], introVideos: [] },
  socialProject: { texts: {} },
  changes: { landing: null, socialProject: null, questions: null, testimonials: null, samples: null }
}
const KEY = 'site/00000000-0000-4000-8000-000000000000.jpg'
const CHANGE = { changedAt: '2026-12-23T10:00:00.000Z', changedBy: null }
const page = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

const NO_VIDEOS: AdminIntroVideos = { keeps: true, revision: null, change: null, videos: [] }

const show = async (content: SiteContent = EMPTY, locale: 'en' | 'uk' = 'en'): Promise<void> => {
  mockGet.mockImplementation((path) =>
    Promise.resolve({
      data: path === '/admin/site-content/videos' ? NO_VIDEOS : content,
      response: { status: 200 }
    })
  )
  renderIn(locale, await WebsitePage({ params: page(locale) }))
}

beforeEach(() => {
  jest.clearAllMocks()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.ContentManage]))
  mockRefresh.mockResolvedValue(true)
  mockImage.mockResolvedValue('anBlZw==')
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
    expect(fieldOf(landing, 'Landing.how.title.en')).toHaveValue('How it really works')
    expect(fieldOf(landing, 'Landing.how.title.uk')).toHaveValue(messages.uk.Landing.how.title)
    expect(screen.getByRole('form', { name: 'Texts of the project’s page' })).toBeInTheDocument()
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

    fireEvent.change(fieldOf(form, 'Landing.how.title.en'), {
      target: { value: '  Changed  ' }
    })
    fireEvent.change(fieldOf(form, 'Landing.how.search.title.uk'), {
      target: { value: 'Змінено' }
    })
    // A blank field is the shipped text
    fireEvent.change(fieldOf(form, 'Landing.how.search.title.en'), {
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

    const field = fieldOf(form, 'Landing.how.title.en')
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
    fireEvent.change(fieldOf(landing, 'Landing.how.title.en'), {
      target: { value: 'x'.repeat(2001) }
    })
    fireEvent.click(within(landing).getByRole('button', { name: 'Save the texts' }))
    expect(within(landing).getByRole('alert')).toHaveTextContent('at most 2000 characters')
    expect(asked).toHaveLength(0)

    const social = screen.getByRole('form', { name: 'Texts of the project’s page' })
    fireEvent.change(fieldOf(social, 'SocialProject.kicker.en'), {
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

    fireEvent.change(fieldOf(form, 'question-0-en'), {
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

  it('shows each sample of the landing page ticked, hides the ones unticked, all of them if wanted, and shows them again (task 25.8)', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/samples': () => json(CHANGE) })
    await show({ ...EMPTY, landing: { ...EMPTY.landing, samplesHidden: ['prices'], introVideos: [] } })
    const form = screen.getByRole('form', { name: 'Samples of the landing page' })
    const box = (name: string): HTMLElement => within(form).getByRole('checkbox', { name })

    expect(box('Show the sample “News”')).toBeChecked()
    expect(box('Show the sample “Prices”')).not.toBeChecked()
    expect(box('Show the sample “Tickets”')).toBeChecked()
    expect(within(form).queryByText(/Every sample is hidden/)).not.toBeInTheDocument()

    fireEvent.click(box('Show the sample “News”'))
    fireEvent.click(box('Show the sample “Tickets”'))
    expect(within(form).getByText(/Every sample is hidden/)).toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: 'Save the samples' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('Saved.')
    expect(asked[0]?.body).toEqual({ hidden: ['news', 'prices', 'tickets'] })
    expect(mockRefresh).toHaveBeenCalled()

    fireEvent.click(box('Show the sample “Prices”'))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the samples' }))
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ hidden: ['news', 'tickets'] })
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
      fireEvent.change(fieldOf(form, name) as Element, { target: { value } })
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

  it('edits both languages of a question and moves one down, and keeps a save that the server could not end the copy of', async () => {
    mockRefresh.mockRejectedValue(new Error('no'))
    const asked = stubApi({ 'PUT /api/admin/site-content/questions': () => json(CHANGE) })
    await show()
    const form = screen.getByRole('form', { name: 'Questions and answers' })

    for (const name of ['question-0-uk', 'answer-0-uk', 'answer-0-en']) {
      fireEvent.change(fieldOf(form, name) as Element, { target: { value: `New ${name}` } })
    }
    fireEvent.click(within(form).getByRole('button', { name: 'Move question 1 down' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('Saved.')
    const body = asked[0]?.body as { entries: { question: { uk: string }; answer: { uk: string; en: string } }[] }
    expect(body.entries[1]).toMatchObject({
      question: { uk: 'New question-0-uk' },
      answer: { uk: 'New answer-0-uk', en: 'New answer-0-en' }
    })
  })

  describe('the questions fold by their question (I-185)', () => {
    const filled = (text: string): SiteQuestion => ({
      question: { uk: text, en: text, ru: text },
      answer: { uk: `A ${text}`, en: `A ${text}`, ru: `A ${text}` }
    })
    const questions = async (texts: readonly string[]): Promise<HTMLElement> => {
      await show({ ...EMPTY, landing: { ...EMPTY.landing, questions: texts.map(filled) } })
      return screen.getByRole('form', { name: 'Questions and answers' })
    }
    const toggles = (form: HTMLElement, expanded: boolean): HTMLElement[] =>
      within(form).queryAllByRole('button', { expanded })
    const answerOf = (form: HTMLElement, index: number): HTMLElement =>
      fieldOf(form, `answer-${String(index)}-en`) as HTMLElement

    it('opens every page with all of them folded, named by the number and the question, and opens and folds each by its own button', async () => {
      const form = await questions(['First?', 'Second?', 'Third?'])
      expect(toggles(form, true)).toHaveLength(0)
      expect(toggles(form, false).map((button) => button.textContent)).toEqual([
        'Question 1: First?',
        'Question 2: Second?',
        'Question 3: Third?'
      ])
      expect(answerOf(form, 1)).not.toBeVisible()

      const second = within(form).getByRole('button', { name: 'Question 2: Second?' })
      second.focus()
      expect(second).toHaveFocus()
      expect(second).toHaveAttribute('aria-controls')
      fireEvent.click(second)

      expect(second).toHaveAttribute('aria-expanded', 'true')
      expect(answerOf(form, 1)).toBeVisible()
      expect(answerOf(form, 0)).not.toBeVisible()
      fireEvent.click(second)
      expect(second).toHaveAttribute('aria-expanded', 'false')
      expect(answerOf(form, 1)).not.toBeVisible()
    })

    it('folds the shipped questions too, and keeps a typed text when its entry is folded and opened again', async () => {
      await show()
      const form = screen.getByRole('form', { name: 'Questions and answers' })
      expect(toggles(form, false)).toHaveLength(5)
      expect(toggles(form, true)).toHaveLength(0)

      fireEvent.click(toggles(form, false)[0] as HTMLElement)
      fireEvent.change(answerOf(form, 0), { target: { value: 'Typed' } })
      fireEvent.click(toggles(form, true)[0] as HTMLElement)
      fireEvent.click(toggles(form, false)[0] as HTMLElement)
      expect(answerOf(form, 0)).toHaveValue('Typed')
    })

    it('opens a question that was just added, and nothing else', async () => {
      const form = await questions(['First?'])

      fireEvent.click(within(form).getByRole('button', { name: 'Add a question' }))

      const buttons = within(form).getAllByRole('button', { name: /^Question \d/ })
      expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['false', 'true'])
      expect(buttons[1]).toHaveTextContent('Question 2')
      expect(answerOf(form, 1)).toBeVisible()
    })

    it('opens the questions whose fields the save refuses, with the error, and leaves the others folded', async () => {
      const asked = stubApi({ 'PUT /api/admin/site-content/questions': () => json(CHANGE) })
      const form = await questions(['First?', 'Second?', 'Third?'])
      fireEvent.change(answerOf(form, 2), { target: { value: '' } })

      fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

      expect(within(form).getByRole('alert')).toHaveTextContent('must be filled in')
      expect(asked).toHaveLength(0)
      expect(toggles(form, true).map((button) => button.textContent)).toEqual(['Question 3: Third?'])
      expect(answerOf(form, 2)).toBeVisible()
      expect(answerOf(form, 0)).not.toBeVisible()
    })

    it('saves the fields of folded questions, since folding does not drop them', async () => {
      const asked = stubApi({ 'PUT /api/admin/site-content/questions': () => json(CHANGE) })
      const form = await questions(['First?', 'Second?'])

      fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

      expect(await within(form).findByRole('status')).toHaveTextContent('Saved.')
      expect(asked[0]).toMatchObject({
        body: { entries: [{ answer: { en: 'A First?' } }, { answer: { en: 'A Second?' } }] }
      })
    })

    it('moves and removes folded questions, the open one staying with its question', async () => {
      const form = await questions(['First?', 'Second?', 'Third?'])
      fireEvent.click(within(form).getByRole('button', { name: 'Question 1: First?' }))

      fireEvent.click(within(form).getByRole('button', { name: 'Move question 1 down' }))
      expect(
        within(form)
          .getAllByRole('button', { name: /^Question \d: / })
          .map((button) => button.textContent)
      ).toEqual(['Question 1: Second?', 'Question 2: First?', 'Question 3: Third?'])
      expect(toggles(form, true).map((button) => button.textContent)).toEqual(['Question 2: First?'])

      fireEvent.click(within(form).getByRole('button', { name: 'Move question 3 up' }))
      expect(toggles(form, true).map((button) => button.textContent)).toEqual(['Question 3: First?'])

      fireEvent.click(within(form).getByRole('button', { name: 'Remove question 1' }))
      expect(toggles(form, true).map((button) => button.textContent)).toEqual(['Question 2: First?'])
      expect(toggles(form, false).map((button) => button.textContent)).toEqual(['Question 1: Third?'])
    })

    it('shows the question of an entry in the language of the admin, and the first it has when that one is blank', async () => {
      await show(
        {
          ...EMPTY,
          landing: {
            ...EMPTY.landing,
            questions: [
              { question: { uk: 'Що?', en: 'What?' }, answer: { uk: 'Це.', en: 'This.' } },
              { question: { uk: 'Хто?', en: '' }, answer: { uk: 'Я.', en: 'I.' } }
            ]
          }
        },
        'uk'
      )
      const form = screen.getByRole('form', { name: 'Запитання й відповіді' })
      expect(toggles(form, false).map((button) => button.textContent)).toEqual([
        'Запитання 1: Що?',
        'Запитання 2: Хто?'
      ])
    })

    it('folds them all again when the shipped questions come back', async () => {
      stubApi({ 'PUT /api/admin/site-content/questions': () => json(CHANGE) })
      const form = await questions(['First?'])
      fireEvent.click(within(form).getByRole('button', { name: 'Question 1: First?' }))
      fireEvent.click(within(form).getByRole('button', { name: 'Back to the shipped questions' }))

      await within(form).findByRole('status')
      expect(toggles(form, false)).toHaveLength(5)
      expect(toggles(form, true)).toHaveLength(0)
    })
  })

  it('moves testimonials, changes a photo and tells a file that is not a picture, and a photo that could not be sent', async () => {
    stubApi({})
    await show({
      ...EMPTY,
      landing: {
        ...EMPTY.landing,
        testimonials: [
          { name: { uk: 'А', en: 'A' }, text: { uk: 'Б', en: 'B' }, photo: null },
          { name: { uk: 'В', en: 'C' }, text: { uk: 'Г', en: 'D' }, photo: null }
        ]
      }
    })
    const form = screen.getByRole('form', { name: 'Testimonials' })

    fireEvent.click(within(form).getByRole('button', { name: 'Move testimonial 2 up' }))
    expect(fieldOf(form, 'name-0-en')?.value).toBe('C')
    fireEvent.click(within(form).getByRole('button', { name: 'Move testimonial 1 down' }))
    expect(fieldOf(form, 'name-0-en')?.value).toBe('A')

    const { NotAnImage } = jest.requireMock<{ NotAnImage: new () => Error }>('../../src/lib/avatar/avatar-image')
    mockImage.mockRejectedValueOnce(new NotAnImage())
    fireEvent.change(form.querySelector('[name="photo-0"]') as Element, {
      target: { files: [new File(['x'], 'me.txt', { type: 'text/plain' })] }
    })
    expect(await within(form).findByRole('alert')).toHaveTextContent('The file is not a picture.')

    mockImage.mockRejectedValueOnce(new Error('canvas'))
    fireEvent.change(form.querySelector('[name="photo-0"]') as Element, {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] }
    })
    await waitFor(() => {
      expect(within(form).getByRole('alert')).toHaveTextContent('cannot be reached')
    })

    // Choosing nothing changes nothing
    fireEvent.change(form.querySelector('[name="photo-0"]') as Element, { target: { files: [] } })
    expect(within(form).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('tells the name of the testimonial’s photo to change, and shows an unlisted file’s answer when the API is unreachable', async () => {
    stubApi({})
    await show({
      ...EMPTY,
      landing: {
        ...EMPTY.landing,
        testimonials: [{ name: { uk: 'А', en: 'A' }, text: { uk: 'Б', en: 'B' }, photo: KEY }]
      }
    })
    const form = screen.getByRole('form', { name: 'Testimonials' })

    expect(within(form).getByText('Change the photo of testimonial 1')).toBeInTheDocument()
    fireEvent.change(fieldOf(form, 'name-0-uk') as Element, { target: { value: 'Інша' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the testimonials' }))

    await waitFor(() => {
      expect(within(form).getByRole('alert')).toBeInTheDocument()
    })
  })

  it('keeps the questions it has when the restore is refused, and the texts after a restore of one language', async () => {
    stubApi({ 'PUT /api/admin/site-content/questions': () => json({ code: 'internal', message: 'No' }, 500) })
    await show({
      ...EMPTY,
      landing: {
        ...EMPTY.landing,
        questions: [{ question: { uk: 'Що?', en: 'What?' }, answer: { uk: 'Це.', en: 'This.' } }]
      }
    })
    const form = screen.getByRole('form', { name: 'Questions and answers' })

    fireEvent.click(within(form).getByRole('button', { name: 'Back to the shipped questions' }))

    await waitFor(() => {
      expect(within(form).getByRole('alert')).toBeInTheDocument()
    })
    expect(within(form).getAllByRole('group')).toHaveLength(1)
  })

  it('shows a text set in one language beside the shipped text of the other', async () => {
    await show({
      ...EMPTY,
      landing: { ...EMPTY.landing, texts: { 'Landing.how.title': { uk: 'Тільки українською' } } }
    })
    const form = screen.getByRole('form', { name: 'Texts of the landing page' })

    expect(fieldOf(form, 'Landing.how.title.uk')?.value).toBe('Тільки українською')
    expect(fieldOf(form, 'Landing.how.title.en')?.value).toBe(messages.en.Landing.how.title)
  })

  it('sends nothing for a text whose field the editor does not hold', () => {
    const sections = [
      {
        name: 'Landing.how',
        entries: [
          { key: 'Landing.how.title', shipped: { uk: 'Як', en: 'How', ru: 'Как', fr: 'How', de: 'How', pl: 'How' } }
        ]
      }
    ]

    expect(textsToSend(sections, {})).toEqual({})
    expect(textsToSend(sections, { 'Landing.how.title': { uk: 'Як', en: ' Mine ', ru: 'Как' } })).toEqual({
      'Landing.how.title': { en: 'Mine' }
    })
  })
})
