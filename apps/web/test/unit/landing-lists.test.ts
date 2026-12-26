import { landingListsOf } from '../../src/lib/site/landing-lists'

describe('the lists of the landing page in the six languages (26.5)', () => {
  const questions = [
    {
      question: { uk: 'Питання', en: 'Question', ru: 'Вопрос', fr: 'Question FR' },
      answer: { uk: 'Відповідь', en: 'Answer', ru: 'Ответ', fr: 'Réponse' }
    }
  ]

  it('reads each language in its own words where an admin wrote them', () => {
    expect(landingListsOf({ questions, testimonials: null }, 'fr').questions).toEqual([
      { question: 'Question FR', answer: 'Réponse' }
    ])
    expect(landingListsOf({ questions, testimonials: null }, 'ru').questions).toEqual([
      { question: 'Вопрос', answer: 'Ответ' }
    ])
  })

  it.each(['de', 'pl'] as const)('reads English for %s where nobody wrote it, never an empty place', (language) => {
    expect(landingListsOf({ questions, testimonials: null }, language).questions).toEqual([
      { question: 'Question', answer: 'Answer' }
    ])
  })

  it('reads English, then Ukrainian, for a new language whose English is missing too', () => {
    const list = [{ question: { uk: 'Питання', en: '' }, answer: { uk: 'Відповідь', en: '' } }]

    expect(landingListsOf({ questions: list, testimonials: null }, 'pl').questions).toEqual([
      { question: 'Питання', answer: 'Відповідь' }
    ])
  })

  it('keeps every language of a testimonial, so that the card reads its own', () => {
    const testimonials = [
      { name: { uk: 'Ганна', en: 'Hanna', pl: 'Hania' }, text: { uk: 'Добре', en: 'Fine', pl: 'Dobrze' }, photo: null }
    ]

    expect(landingListsOf({ questions: null, testimonials }, 'pl').testimonials).toEqual([
      { name: testimonials[0]?.name, text: testimonials[0]?.text }
    ])
  })
})
