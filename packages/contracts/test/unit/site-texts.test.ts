import {
  LANDING_SAMPLES,
  siteSamplesSchema,
  sitePhotoKeyOf,
  sitePhotoPathOf,
  siteQuestionsSchema,
  siteTestimonialsSchema,
  siteTextKeySchema,
  siteTextScopeOf,
  siteTextsSchema
} from '../../src/index.js'

const KEY = 'site/00000000-0000-4000-8000-000000000000.jpg'
const both = (text: string): { uk: string; en: string } => ({ uk: text, en: text })

describe('the words of the website that an admin edits (task 14.10)', () => {
  it('puts a key in the group of its page: the landing page’s, the social project’s, or none', () => {
    expect(siteTextScopeOf('Landing.how.title')).toBe('landing')
    expect(siteTextScopeOf('Site.lead')).toBe('landing')
    expect(siteTextScopeOf('SocialProject.lead')).toBe('social-project')
    // The card of the social project on the landing page is as hidden as its page
    expect(siteTextScopeOf('Landing.more.social.title')).toBeNull()
    expect(siteTextScopeOf('Site.title')).toBeNull()
    expect(siteTextScopeOf('Cabinet.title')).toBeNull()
  })

  it('takes the key of a message only', () => {
    for (const good of ['Landing.how.title', 'Site.lead', 'A.b_c.d1'])
      expect(siteTextKeySchema.safeParse(good).success).toBe(true)
    for (const bad of ['Landing', '.x.y', 'a b.c', 'a..b', `A.${'b'.repeat(120)}`, '1.a']) {
      expect(siteTextKeySchema.safeParse(bad).success).toBe(false)
    }
  })

  it('takes a text in one or both languages, plain, with the braces of a placeholder only', () => {
    const accepted = (text: unknown): boolean => siteTextsSchema.safeParse({ 'Landing.a.b': text }).success

    expect(accepted({ en: 'Made on {date}' })).toBe(true)
    expect(accepted({ uk: 'Привіт', en: 'Hello' })).toBe(true)
    // Every language of the website (26.5)
    expect(accepted({ fr: 'Bonjour' })).toBe(true)
    expect(accepted({ uk: 'a', en: 'b', ru: 'c', fr: 'd', de: 'e', pl: 'f' })).toBe(true)
    expect(accepted({ pl: '' })).toBe(false)
    for (const refused of [
      {},
      { xx: 'x' },
      { en: '' },
      { en: '{' },
      { en: 'a }' },
      { en: '{a b}' },
      { en: '<b>' },
      { en: 'a\nb' }
    ]) {
      expect(accepted(refused)).toBe(false)
    }
  })

  it('takes the other languages of a question and a testimonial where they are written, and refuses one that is blank (26.5)', () => {
    const question = { question: both('Why?'), answer: both('Because.') }
    const more = (text: string): object => ({ ru: text, fr: text, de: text, pl: text })
    const written = { question: { ...both('Why?'), ...more('Q') }, answer: { ...both('Because.'), ...more('A') } }

    expect(siteQuestionsSchema.safeParse({ entries: [question, written] }).success).toBe(true)
    expect(
      siteQuestionsSchema.safeParse({ entries: [{ ...written, answer: { ...written.answer, fr: '' } }] }).success
    ).toBe(false)
    expect(
      siteQuestionsSchema.safeParse({ entries: [{ ...written, question: { ...written.question, es: 'x' } }] }).success
    ).toBe(false)
    expect(
      siteTestimonialsSchema.safeParse({
        entries: [{ name: { ...both('Ann'), ...more('A') }, text: { ...both('Fine'), ...more('F') }, photo: null }]
      }).success
    ).toBe(true)
  })

  it('takes questions and testimonials with both languages, a photo key of the folder only, and at most thirty', () => {
    const question = { question: both('Why?'), answer: both('Because.') }
    const person = { name: both('Ann'), text: both('Fine'), photo: KEY }

    expect(siteQuestionsSchema.safeParse({ entries: null }).success).toBe(true)
    expect(siteQuestionsSchema.safeParse({ entries: [question] }).success).toBe(true)
    expect(siteQuestionsSchema.safeParse({ entries: [{ ...question, question: { uk: 'x' } }] }).success).toBe(false)
    expect(siteQuestionsSchema.safeParse({ entries: Array.from({ length: 31 }, () => question) }).success).toBe(false)
    expect(siteTestimonialsSchema.safeParse({ entries: [person, { ...person, photo: null }] }).success).toBe(true)
    for (const photo of [
      'avatars/00000000-0000-4000-8000-000000000000.jpg',
      'site/../x.jpg',
      '/site/x.jpg',
      'site/x.png'
    ]) {
      expect(siteTestimonialsSchema.safeParse({ entries: [{ ...person, photo }] }).success).toBe(false)
    }
  })

  it('names a photo by its key in the storage and by the path of the API that serves it', () => {
    expect(sitePhotoKeyOf('00000000-0000-4000-8000-000000000000.jpg')).toBe(KEY)
    expect(sitePhotoPathOf(KEY)).toBe(`/api/files/${KEY}`)
  })

  it('names the samples of the landing page that are hidden, each once, none or all of them (task 25.8)', () => {
    expect(siteSamplesSchema.safeParse({ hidden: [] }).success).toBe(true)
    expect(siteSamplesSchema.safeParse({ hidden: [...LANDING_SAMPLES] }).success).toBe(true)
    expect(siteSamplesSchema.safeParse({ hidden: ['prices', 'news'] }).success).toBe(true)
    for (const hidden of [['news', 'news'], ['sports'], 'news', [...LANDING_SAMPLES, 'news']]) {
      expect(siteSamplesSchema.safeParse({ hidden }).success).toBe(false)
    }
    expect(siteSamplesSchema.safeParse({}).success).toBe(false)
    expect(siteSamplesSchema.safeParse({ hidden: [], more: 1 }).success).toBe(false)
  })
})
