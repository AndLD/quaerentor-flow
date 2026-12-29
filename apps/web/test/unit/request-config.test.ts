/**
 * @jest-environment node
 */
import type { SiteWords } from '@quaerentor/contracts'
import { messages } from '../../src/i18n/messages'
import config from '../../src/i18n/request'

let mockLocale: string | undefined = 'en'
let mockWords: SiteWords = {
  texts: {},
  questions: null,
  testimonials: null,
  samplesHidden: [],
  introVideos: [],
  introPlaces: []
}

jest.mock('next/root-params', () => ({ locale: () => Promise.resolve(mockLocale) }))
jest.mock('next-intl/server', () => ({ getRequestConfig: (make: () => unknown) => make }))
jest.mock('../../src/lib/site/site-words', () => ({ readLandingWords: () => Promise.resolve(mockWords) }))

const read = (): Promise<{ locale: string; messages: typeof messages.en }> =>
  (config as unknown as () => Promise<{ locale: string; messages: typeof messages.en }>)()

beforeEach(() => {
  mockLocale = 'en'
  mockWords = { texts: {}, questions: null, testimonials: null, samplesHidden: [], introVideos: [], introPlaces: [] }
})

describe('the messages of a request (task 14.10)', () => {
  it('are the shipped ones while an admin set none', async () => {
    expect((await read()).messages).toBe(messages.en)
  })

  it('carry the texts an admin set for the language of the page', async () => {
    mockWords = {
      texts: { 'Landing.how.title': { en: 'How it really works' }, 'Site.lead': { uk: 'Мій' } },
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    }

    const english = await read()
    expect(english.messages.Landing.how.title).toBe('How it really works')
    expect(english.messages.Site.lead).toBe(messages.en.Site.lead)
    mockLocale = 'uk'
    expect((await read()).messages.Site.lead).toBe('Мій')
  })

  it('fall back to the default language for an address with no known language', async () => {
    mockLocale = 'xx'

    expect((await read()).locale).toBe('uk')
  })
})
