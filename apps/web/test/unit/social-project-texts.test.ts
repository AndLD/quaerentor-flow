/**
 * @jest-environment node
 */
import type { SiteWords } from '@quaerentor/contracts'
import { messages } from '../../src/i18n/messages'
import { socialProjectTranslator } from '../../src/lib/site/social-project-texts'

let mockLocale: 'en' | 'uk' = 'en'
let mockWords: SiteWords = {
  texts: {},
  questions: null,
  testimonials: null,
  samplesHidden: [],
  introVideos: [],
  introPlaces: []
}

jest.mock('next-intl/server', () => ({
  getLocale: () => Promise.resolve(mockLocale),
  getMessages: () => Promise.resolve(messages[mockLocale])
}))
jest.mock('../../src/lib/site/site-words', () => ({ readSocialProjectWords: () => Promise.resolve(mockWords) }))

beforeEach(() => {
  mockLocale = 'en'
  mockWords = { texts: {}, questions: null, testimonials: null, samplesHidden: [], introVideos: [], introPlaces: [] }
})

describe('the translator of the social project’s page (task 14.10)', () => {
  it('says the shipped words while an admin set none', async () => {
    const t = await socialProjectTranslator()

    expect(t('lead')).toBe(messages.en.SocialProject.lead)
  })

  it('says the words an admin set, in the language of the page only', async () => {
    mockWords = {
      texts: { 'SocialProject.lead': { en: 'A lead of mine' }, 'SocialProject.kicker': { uk: 'Мій' } },
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    }

    expect((await socialProjectTranslator())('lead')).toBe('A lead of mine')
    expect((await socialProjectTranslator())('kicker')).toBe(messages.en.SocialProject.kicker)
    mockLocale = 'uk'
    expect((await socialProjectTranslator())('kicker')).toBe('Мій')
  })
})
