import { shippedQuestions } from '../../src/lib/site/editable-texts'

// French has written the first question and not the rest: the list that the editor starts from holds its own words, never English as French (26.5)
jest.mock('../../src/i18n/messages', () => {
  const actual = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
  const { QUESTIONS: ids } = jest.requireActual<typeof import('../../src/lib/site/pages')>('../../src/lib/site/pages')
  return {
    ...actual,
    written: {
      ...actual.written,
      fr: { Landing: { questions: { [ids[0] as string]: { question: 'Une question ?', answer: 'Une réponse.' } } } },
      de: { Landing: { questions: { [ids[0] as string]: { question: '', answer: 'Antwort' } } } },
      pl: { Landing: { questions: { [ids[0] as string]: { question: '', answer: 'Odpowiedź' } } } }
    }
  }
})

describe('the questions that the editor starts from', () => {
  it('hold the words that a new language has written, and no gap that is English', () => {
    const [first, second] = shippedQuestions()

    expect(first?.question).toMatchObject({ fr: 'Une question ?' })
    expect(first?.answer).toMatchObject({ fr: 'Une réponse.', de: 'Antwort' })
    // A text that is empty is no text
    expect(first?.question).not.toHaveProperty('de')
    expect(first?.question).not.toHaveProperty('pl')
    expect(second?.question).not.toHaveProperty('fr')
    expect(second?.answer).not.toHaveProperty('fr')
  })
})
