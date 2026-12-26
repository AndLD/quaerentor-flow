import { messages } from '../../src/i18n/messages'
import { editableSections, shippedQuestions } from '../../src/lib/site/editable-texts'
import { textsOf, withSiteTexts } from '../../src/lib/site/site-texts'

const SAMPLE = {
  Landing: { how: { title: 'How', nested: { deep: 'Deep' } }, made: 'On {date}, by {who}' },
  Site: { lead: 'Lead', title: 'Name' },
  Cabinet: { title: 'Cabinet' }
}

describe('the texts that an admin set over the messages (task 14.10)', () => {
  it('takes the text of the language in the place of the shipped one, and leaves the other language and every other text', () => {
    const merged = withSiteTexts(
      SAMPLE,
      { 'Landing.how.title': { en: 'How it works' }, 'Landing.how.nested.deep': { en: 'Deeper' } },
      'en'
    )

    expect(merged.Landing.how).toEqual({ title: 'How it works', nested: { deep: 'Deeper' } })
    expect(merged.Site).toBe(SAMPLE.Site)
    expect(withSiteTexts(SAMPLE, { 'Landing.how.title': { en: 'How it works' } }, 'uk')).toBe(SAMPLE)
    expect(SAMPLE.Landing.how.title).toBe('How')
  })

  it('ignores a key that no shipped text has, a key that leads to more than a text, and a path through a prototype', () => {
    const texts = {
      'Landing.how.missing': { en: 'No' },
      'Landing.how': { en: 'A branch' },
      'Landing.how.title.extra': { en: 'Past a text' },
      '__proto__.polluted': { en: 'Yes' },
      'Landing.constructor.name': { en: 'Yes' }
    }
    expect(withSiteTexts(SAMPLE, texts, 'en')).toBe(SAMPLE)
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
  })

  it('keeps the placeholders of the shipped text only, so that a message cannot fail to format', () => {
    const only = (text: string): unknown => withSiteTexts(SAMPLE, { 'Landing.made': { en: text } }, 'en').Landing.made
    expect(only('Made on {date}')).toBe('Made on {date}')
    expect(only('{who} on {date}')).toBe('{who} on {date}')
    expect(only('No placeholder')).toBe('No placeholder')
    expect(only('Made {when}')).toBe(SAMPLE.Landing.made)
  })

  it('lists the texts under a prefix, whole keys, in the order of the messages', () => {
    expect([...textsOf(SAMPLE, ['Landing', 'Site.lead']).keys()]).toEqual([
      'Landing.how.title',
      'Landing.how.nested.deep',
      'Landing.made',
      'Site.lead'
    ])
  })

  it('offers every text of the landing page but the questions, and the social project’s page, each with both shipped languages', () => {
    const landing = editableSections('landing').flatMap(({ entries }) => entries.map(({ key }) => key))
    expect(landing).toContain('Landing.how.describe.title')
    expect(landing).toContain('Site.lead')
    expect(landing).not.toContain('Site.title')
    expect(landing.filter((key) => key.startsWith('Landing.more.social.'))).toEqual([])
    expect(landing.filter((key) => key.startsWith('Landing.questions.'))).toEqual([])
    const social = editableSections('social-project')
    expect(social.every(({ entries }) => entries.every(({ key }) => key.startsWith('SocialProject.')))).toBe(true)
    const first = editableSections('landing')[0]?.entries[0]
    expect(first?.shipped.uk).not.toBe(first?.shipped.en)
  })

  it('offers the questions the web app ships with, in each language', () => {
    const questions = shippedQuestions()
    expect(questions).toHaveLength(Object.keys(messages.en.Landing.questions).length - 1)
    // French, German and Polish add their own words once they are written, so that the three first ones are what is asked of every language
    expect(questions[0]).toMatchObject({
      question: {
        uk: messages.uk.Landing.questions.what.question,
        en: messages.en.Landing.questions.what.question,
        ru: messages.ru.Landing.questions.what.question,
        fr: messages.fr.Landing.questions.what.question,
        // Polish is in it once its file holds the text; French and German's do (tasks 26.2, 26.3)
        de: messages.de.Landing.questions.what.question
      },
      answer: {
        uk: messages.uk.Landing.questions.what.answer,
        en: messages.en.Landing.questions.what.answer,
        ru: messages.ru.Landing.questions.what.answer,
        fr: messages.fr.Landing.questions.what.answer,
        de: messages.de.Landing.questions.what.answer
      }
    })
  })
})
