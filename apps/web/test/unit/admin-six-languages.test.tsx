import type {
  AdminIntroVideos,
  BotLanguage,
  IntroLanguagePlaces,
  IntroVideo,
  SiteQuestion,
  SiteTestimonial
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LegalPanel } from '../../src/components/admin/legal/legal-panel'
import { NoticePanel } from '../../src/components/admin/notice-panel'
import { IntroVideosEditor } from '../../src/components/admin/website/intro-videos-editor'
import { QuestionsEditor } from '../../src/components/admin/website/questions-editor'
import { TestimonialsEditor } from '../../src/components/admin/website/testimonials-editor'
import { type TextSection, TextsEditor, textsToSend } from '../../src/components/admin/website/texts-editor'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

// The editors of the admin area write every language of the website (task 26.5). Which of them an editor offers is `LOCALES`: the three written
// ones on production, all six where the preview is on; this file sets it by test.
const SIX: readonly BotLanguage[] = ['uk', 'en', 'ru', 'fr', 'de', 'pl']
const THREE: readonly BotLanguage[] = ['uk', 'en', 'ru']
// `var`, since the mock below is hoisted above the file's own declarations and reads this only when a component renders
// eslint-disable-next-line no-var
var offered: readonly BotLanguage[] = SIX

jest.mock('../../src/i18n/locales', () => ({
  ...jest.requireActual<object>('../../src/i18n/locales'),
  get LOCALES(): readonly BotLanguage[] {
    return offered
  }
}))
jest.mock('../../src/lib/site/refresh-site-words', () => ({ refreshSiteWords: () => Promise.resolve(true) }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/website',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

beforeEach(() => {
  offered = SIX
})

const tab = (name: string): HTMLElement => screen.getByRole('tab', { name: new RegExp(`^${name}`) })
const tabNames = (): string[] => screen.getAllByRole('tab').map((each) => each.textContent.trim())

describe('the tabs of the languages of an editor (26.5)', () => {
  it('has a tab for each language offered, and says which is empty and which is optional', () => {
    renderIn('en', <NoticePanel audience={{ users: 3 }} />)

    expect(tabNames()).toEqual([
      'Українська, no text yet',
      'English, no text yet',
      'Русский, optional, no text yet',
      'Français, optional, no text yet',
      'Deutsch, optional, no text yet',
      'Polski, optional, no text yet'
    ])
    fireEvent.click(tab('Deutsch'))
    fireEvent.change(screen.getByLabelText('Text, Deutsch'), { target: { value: 'Guten Tag' } })
    expect(tab('Deutsch')).toHaveAttribute('data-empty', 'false')
    expect(tab('Polski')).toHaveAttribute('data-empty', 'true')
    expect(tab('Deutsch')).toHaveAttribute('aria-selected', 'true')
  })

  it('offers three tabs while the three languages in preview are hidden', () => {
    offered = THREE
    renderIn('en', <NoticePanel audience={{ users: 3 }} />)

    expect(screen.getAllByRole('tab')).toHaveLength(3)
  })
})

describe('the notice in six languages', () => {
  it('sends the languages that hold a text, and leaves out the optional ones that are empty', async () => {
    const asked = stubApi({ 'POST /api/admin/notices': () => json({ users: 3 }) })
    renderIn('en', <NoticePanel audience={{ users: 3 }} />)

    for (const [name, text] of [
      ['Українська', 'Привіт'],
      ['English', 'Hello'],
      ['Français', ' Bonjour '],
      ['Polski', '   ']
    ] as const) {
      fireEvent.click(tab(name))
      fireEvent.change(screen.getByLabelText(`Text, ${name}`), { target: { value: text } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(await screen.findByText('Bonjour')).toBeInTheDocument()
    expect(screen.getAllByRole('figure')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Send to 3 people' }))
    await screen.findByRole('status')
    expect(asked[0]?.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
      uk: 'Привіт',
      en: 'Hello',
      fr: 'Bonjour'
    })
  })

  it('opens the tab of the language whose text is refused', () => {
    stubApi({})
    renderIn('en', <NoticePanel audience={{ users: 3 }} />)
    fireEvent.click(tab('Українська'))
    fireEvent.change(screen.getByLabelText('Text, Українська'), { target: { value: 'Привіт' } })
    fireEvent.click(tab('English'))
    fireEvent.change(screen.getByLabelText('Text, English'), { target: { value: 'Hello' } })
    fireEvent.click(tab('Deutsch'))
    fireEvent.change(screen.getByLabelText('Text, Deutsch'), { target: { value: 'x'.repeat(501) } })
    fireEvent.click(tab('Українська'))

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(tab('Deutsch')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Write the text, up to 500 characters.')).toBeInTheDocument()
  })
})

const ENTRY = (extra: Partial<SiteQuestion['question']> = {}): SiteQuestion => ({
  question: { uk: 'Питання', en: 'Question', ...extra },
  answer: { uk: 'Відповідь', en: 'Answer', ...extra }
})

describe('the questions in six languages', () => {
  it('saves a language that was written, and drops one that was left blank, and keeps what an old list had', async () => {
    const asked = stubApi({
      'PUT /api/admin/site-content/questions': () => json({ changedAt: '2027-01-01T00:00:00Z', changedBy: null })
    })
    // A list saved before the new languages: Ukrainian, English and Russian only
    const saved = [ENTRY({ ru: 'Русский' })]
    renderIn('en', <QuestionsEditor saved={saved} shipped={[]} />)
    const form = screen.getByRole('form', { name: 'Questions and answers' })
    fireEvent.click(within(form).getByRole('button', { name: /^Question 1/ }))

    fireEvent.click(within(form).getByRole('tab', { name: /^Français/ }))
    fireEvent.change(form.querySelector('[name="question-0-fr"]') as Element, { target: { value: 'Une question ?' } })
    fireEvent.change(form.querySelector('[name="answer-0-fr"]') as Element, { target: { value: 'Une réponse.' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^Deutsch/ }))
    fireEvent.change(form.querySelector('[name="question-0-de"]') as Element, { target: { value: '  ' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

    await screen.findByRole('status')
    expect(asked[0]?.body).toEqual({
      entries: [
        {
          question: { uk: 'Питання', en: 'Question', ru: 'Русский', fr: 'Une question ?' },
          answer: { uk: 'Відповідь', en: 'Answer', ru: 'Русский', fr: 'Une réponse.' }
        }
      ]
    })
  })

  it('keeps a text of a language that the editor does not offer, and never sends an empty place', async () => {
    offered = THREE
    const asked = stubApi({
      'PUT /api/admin/site-content/questions': () => json({ changedAt: '2027-01-01T00:00:00Z', changedBy: null })
    })
    renderIn('en', <QuestionsEditor saved={[ENTRY({ fr: 'Stocké' })]} shipped={[]} />)
    const form = screen.getByRole('form', { name: 'Questions and answers' })

    expect(within(form).getAllByRole('tab')).toHaveLength(3)
    fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

    await screen.findByRole('status')
    expect(asked[0]?.body).toEqual({
      entries: [
        {
          question: { uk: 'Питання', en: 'Question', fr: 'Stocké' },
          answer: { uk: 'Відповідь', en: 'Answer', fr: 'Stocké' }
        }
      ]
    })
  })

  it('marks a language that some entry lacks, and opens the tab of a refused field', async () => {
    const asked = stubApi({})
    renderIn('en', <QuestionsEditor saved={[ENTRY({ fr: 'Oui' }), ENTRY()]} shipped={[]} />)
    const form = screen.getByRole('form', { name: 'Questions and answers' })
    expect(within(form).getByRole('tab', { name: /^Français/ })).toHaveAttribute('data-empty', 'true')
    expect(within(form).getByRole('tab', { name: /^Українська/ })).toHaveAttribute('data-empty', 'false')

    fireEvent.click(within(form).getByRole('button', { name: /^Question 1/ }))
    fireEvent.click(within(form).getByRole('tab', { name: /^English/ }))
    fireEvent.change(form.querySelector('[name="question-0-en"]') as Element, { target: { value: '' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^Українська/ }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the questions' }))

    await waitFor(() => {
      expect(within(form).getByRole('tab', { name: /^English/ })).toHaveAttribute('aria-selected', 'true')
    })
    expect(asked).toHaveLength(0)
  })
})

describe('the testimonials in six languages', () => {
  const PERSON: SiteTestimonial = {
    name: { uk: 'Ганна', en: 'Hanna' },
    text: { uk: 'Корисно', en: 'Useful' },
    photo: null
  }

  it('saves a language that was written next to the others, and none that was left empty', async () => {
    const asked = stubApi({
      'PUT /api/admin/site-content/testimonials': () => json({ changedAt: '2027-01-01T00:00:00Z', changedBy: null })
    })
    renderIn('en', <TestimonialsEditor saved={[PERSON]} />)
    const form = screen.getByRole('form', { name: 'Testimonials' })

    fireEvent.click(within(form).getByRole('tab', { name: /^Polski/ }))
    fireEvent.change(form.querySelector('[name="name-0-pl"]') as Element, { target: { value: 'Hania' } })
    fireEvent.change(form.querySelector('[name="text-0-pl"]') as Element, { target: { value: 'Bardzo przydatne' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the testimonials' }))

    await screen.findByRole('status')
    expect(asked[0]?.body).toEqual({
      entries: [
        {
          name: { uk: 'Ганна', en: 'Hanna', pl: 'Hania' },
          text: { uk: 'Корисно', en: 'Useful', pl: 'Bardzo przydatne' },
          photo: null
        }
      ]
    })
  })
})

describe('the testimonials that the schema refuses', () => {
  it('open the tab of the language whose field it is, and send nothing', async () => {
    const asked = stubApi({})
    const person: SiteTestimonial = {
      name: { uk: 'Ганна', en: 'Hanna' },
      text: { uk: 'Корисно', en: 'Useful' },
      photo: null
    }
    renderIn('en', <TestimonialsEditor saved={[person]} />)
    const form = screen.getByRole('form', { name: 'Testimonials' })
    fireEvent.click(within(form).getByRole('tab', { name: /^English/ }))
    fireEvent.change(form.querySelector('[name="name-0-en"]') as Element, { target: { value: '' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^Українська/ }))

    fireEvent.click(within(form).getByRole('button', { name: 'Save the testimonials' }))

    await waitFor(() => {
      expect(within(form).getByRole('tab', { name: /^English/ })).toHaveAttribute('aria-selected', 'true')
    })
    expect(asked).toHaveLength(0)
  })
})

describe('the texts of the website in six languages', () => {
  const sections: readonly TextSection[] = [
    {
      name: 'Landing.how',
      entries: [
        {
          key: 'Landing.how.title',
          shipped: { uk: 'Як', en: 'How', ru: 'Как', fr: 'How', de: 'How', pl: 'How' }
        }
      ]
    }
  ]

  it('sends a text of a new language, and nothing for a language that shows the shipped text', async () => {
    const asked = stubApi({
      'PUT /api/admin/site-content/texts/landing': () => json({ changedAt: '2027-01-01T00:00:00Z', changedBy: null })
    })
    renderIn('en', <TextsEditor scope="landing" sections={sections} set={{}} />)
    const form = screen.getByRole('form', { name: 'Texts of the landing page' })
    fireEvent.click(within(form).getByText('Landing.how'))

    fireEvent.click(within(form).getByRole('tab', { name: /^Français/ }))
    fireEvent.change(form.querySelector('[name="Landing.how.title.fr"]') as Element, { target: { value: 'Comment' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the texts' }))

    await screen.findByRole('status')
    expect(asked[0]?.body).toEqual({ texts: { 'Landing.how.title': { fr: 'Comment' } } })
  })

  it('takes back the shipped text of the language on the screen only, and keeps what was written in the others', async () => {
    const asked = stubApi({
      'PUT /api/admin/site-content/texts/landing': () => json({ changedAt: '2027-01-01T00:00:00Z', changedBy: null })
    })
    const set = { 'Landing.how.title': { uk: 'Моє', en: 'Mine', ru: 'Моё', fr: 'Le mien' } }
    renderIn('en', <TextsEditor scope="landing" sections={sections} set={set} />)
    const form = screen.getByRole('form', { name: 'Texts of the landing page' })
    fireEvent.click(within(form).getByText('Landing.how'))

    fireEvent.click(within(form).getByRole('tab', { name: /^Русский/ }))
    fireEvent.click(within(form).getByRole('button', { name: 'Back to the shipped text' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the texts' }))

    await screen.findByRole('status')
    expect(asked[0]?.body).toEqual({ texts: { 'Landing.how.title': { uk: 'Моє', en: 'Mine', fr: 'Le mien' } } })
  })

  it('keeps a stored text of a language that is not offered, so that a save never loses it', () => {
    expect(
      textsToSend(sections, {
        'Landing.how.title': { uk: 'Як', en: 'How', ru: 'Как', fr: 'Comment', de: 'How', pl: 'How' }
      })
    ).toEqual({ 'Landing.how.title': { fr: 'Comment' } })
  })
})

describe('the legal versions in six languages', () => {
  const text = (
    title: string
  ): { title: string; lead: string; sections: { heading: string; paragraphs: string[] }[] } => ({
    title,
    lead: `${title} lead`,
    sections: [{ heading: '1. One', paragraphs: [`${title} paragraph`] }]
  })
  const legal = {
    activeUsers: 4,
    documents: [{ document: 'terms' as const, accepted: true, versions: [] }]
  }

  it('starts every language from its own stored text, and publishes the ones that hold one, with their summaries', async () => {
    const asked = stubApi({
      'POST /api/admin/legal/terms': () =>
        json({ document: 'terms', version: '2027-01-02', effectiveAt: '2027-01-02T00:00:00.000Z' })
    })
    const start = { uk: text('Умови'), en: text('Terms'), fr: text('Conditions') }
    renderIn('en', <LegalPanel legal={legal} inForce={[{ document: 'terms', texts: start }]} timeZone="UTC" />)
    fireEvent.click(screen.getByRole('button', { name: 'Write a new version' }))
    const form = screen.getByRole('form', { name: 'A new version' })

    expect(within(form).getAllByRole('tab')).toHaveLength(6)
    expect(within(form).getByRole('tab', { name: /^Français/ })).toHaveAttribute('data-empty', 'false')
    expect(within(form).getByRole('tab', { name: /^Deutsch/ })).toHaveAttribute('data-empty', 'true')
    fireEvent.click(within(form).getByRole('tab', { name: /^Français/ }))
    expect(within(form).getByLabelText('Title')).toHaveValue('Conditions')
    fireEvent.change(within(form).getByLabelText('What changed, in Français'), { target: { value: 'Une section' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^Українська/ }))
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Розділ' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^English/ }))
    fireEvent.change(within(form).getByLabelText('What changed, in English'), { target: { value: 'A section' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    await screen.findByRole('status')
    const body = asked[0]?.body as { texts: object; summary: object }
    expect(Object.keys(body.texts)).toEqual(['uk', 'en', 'fr'])
    expect(body.summary).toEqual({ uk: 'Розділ', en: 'A section', fr: 'Une section' })
  })

  it('keeps the text of a language that is not offered in the new version, never dropping a stored one', async () => {
    offered = THREE
    const asked = stubApi({
      'POST /api/admin/legal/terms': () =>
        json({ document: 'terms', version: '2027-01-02', effectiveAt: '2027-01-02T00:00:00.000Z' })
    })
    const start = { uk: text('Умови'), en: text('Terms'), pl: text('Warunki') }
    renderIn('en', <LegalPanel legal={legal} inForce={[{ document: 'terms', texts: start }]} timeZone="UTC" />)
    fireEvent.click(screen.getByRole('button', { name: 'Write a new version' }))
    const form = screen.getByRole('form', { name: 'A new version' })
    expect(within(form).getAllByRole('tab')).toHaveLength(3)
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Розділ' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^English/ }))
    fireEvent.change(within(form).getByLabelText('What changed, in English'), { target: { value: 'A section' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    await screen.findByRole('status')
    const body = asked[0]?.body as { texts: Record<string, { title: string }> }
    expect(Object.keys(body.texts)).toEqual(['uk', 'en', 'pl'])
    expect(body.texts['pl']?.title).toBe('Warunki')
  })

  it('opens the tab of a language whose summary is refused, and sends nothing', async () => {
    const asked = stubApi({})
    renderIn(
      'en',
      <LegalPanel
        legal={legal}
        inForce={[{ document: 'terms', texts: { uk: text('Умови'), en: text('Terms') } }]}
        timeZone="UTC"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Write a new version' }))
    const form = screen.getByRole('form', { name: 'A new version' })
    fireEvent.change(within(form).getByLabelText('What changed, in Українська'), { target: { value: 'Розділ' } })

    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    await waitFor(() => {
      expect(within(form).getByRole('tab', { name: /^English/ })).toHaveAttribute('aria-selected', 'true')
    })
    expect(asked).toHaveLength(0)
  })

  it('opens the tab of a language whose text cannot be read, and sends nothing', async () => {
    const asked = stubApi({})
    renderIn(
      'en',
      <LegalPanel
        legal={legal}
        inForce={[{ document: 'terms', texts: { uk: text('Умови'), en: text('Terms') } }]}
        timeZone="UTC"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Write a new version' }))
    const form = screen.getByRole('form', { name: 'A new version' })
    fireEvent.click(within(form).getByRole('tab', { name: /^Polski/ }))
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Warunki' } })
    fireEvent.click(within(form).getByRole('tab', { name: /^Українська/ }))

    fireEvent.click(within(form).getByRole('button', { name: 'Publish the version' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Yes, publish it' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('must begin with a “## ” heading')
    expect(within(form).getByRole('tab', { name: /^Polski/ })).toHaveAttribute('aria-selected', 'true')
    expect(asked).toHaveLength(0)
  })
})

describe('the intro video in six languages (I-166, 26.5)', () => {
  const kept: IntroVideo = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Launch',
    video: 'site-videos/00000000-0000-4000-8000-0000000000aa.mp4',
    seconds: 42,
    shape: null,
    computerPlayer: null,
    phonePlayer: null,
    poster: 'site-videos/00000000-0000-4000-8000-0000000000bb.jpg',
    subtitles: {},
    languages: ['uk', 'fr'],
    type: 'video/mp4',
    bytes: 1024
  }
  const list = (video: IntroVideo): AdminIntroVideos => ({
    keeps: true,
    revision: 1,
    change: null,
    videos: [video],
    places: ['uk', 'en', 'ru', 'fr', 'de', 'pl'].map((language) => ({
      language: language as IntroLanguagePlaces['language'],
      computer: { video: null, player: null },
      phone: { video: null, player: null }
    }))
  })

  it('offers a form for each language, with the video that it has chosen, and saves one language by itself', async () => {
    const asked = stubApi({ 'PUT /api/admin/site-content/video-places/pl': () => json(list(kept)) })
    renderIn('en', <IntroVideosEditor initial={list(kept)} />)
    const places = screen.getByTestId('intro-places')

    expect(within(places).getAllByRole('form')).toHaveLength(6)
    expect(within(places).getByRole('form', { name: 'Français' })).toHaveTextContent('Video on both devices')
    expect(
      within(within(places).getByRole('form', { name: 'Français' })).getByRole('combobox', {
        name: 'Video on both devices'
      })
    ).toHaveValue(kept.id)
    const polish = within(places).getByRole('form', { name: 'Polski' })
    fireEvent.change(within(polish).getByRole('combobox', { name: 'Video on both devices' }), {
      target: { value: kept.id }
    })
    fireEvent.click(within(polish).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(asked.length).toBeGreaterThan(0)
    })
    expect(asked[0]?.body).toMatchObject({ shared: kept.id })
  })

  it('offers three while the others are hidden, and a save of one of them changes no other language', async () => {
    offered = THREE
    const asked = stubApi({ 'PUT /api/admin/site-content/video-places/en': () => json(list(kept)) })
    renderIn('en', <IntroVideosEditor initial={list(kept)} />)
    const places = screen.getByTestId('intro-places')

    expect(within(places).getAllByRole('form')).toHaveLength(3)
    const english = within(places).getByRole('form', { name: 'English' })
    fireEvent.change(within(english).getByRole('combobox', { name: 'Video on both devices' }), {
      target: { value: kept.id }
    })
    fireEvent.click(within(english).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(asked.length).toBeGreaterThan(0)
    })
    // The languages that are hidden are not in the request: the one that is saved is the one named by its path
    expect(Object.keys(asked[0]?.body as object).sort()).toEqual(['computer', 'phone', 'revision', 'shared'])
  })
})
