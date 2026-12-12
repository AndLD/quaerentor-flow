import { cleanGeneratedText, generatedTextProblem } from '../../../../src/writing/domain/generated-text.js'

describe('cleanGeneratedText', () => {
  it('makes one line with single spaces', () => {
    expect(cleanGeneratedText('  Ви\n  сильні\t! ')).toBe('Ви сильні !')
  })
})

describe('generatedTextProblem', () => {
  it('takes a new text of at most the limit, counted in characters', () => {
    expect(generatedTextProblem('Ви 💛', 4, ['Інші слова'])).toBeUndefined()
    expect(generatedTextProblem('Ви 💛!', 4, [])).toBe('the text has 5 characters, over the limit of 4')
  })

  it.each(['', ' … '])('refuses a text with no letter or digit: %j', (text) => {
    expect(generatedTextProblem(text, 150, [])).toBe('the text is empty')
  })

  it.each(['бережіть себе', 'Бережіть  себе!', '«БЕРЕЖІТЬ, СЕБЕ»'])(
    'refuses a repeat without regard to case, spaces and punctuation: %s',
    (text) => {
      expect(generatedTextProblem(text, 150, ['Ви сильні', 'Бережіть себе.'])).toBe(
        'the text repeats the one of an earlier post'
      )
    }
  )

  it('takes a text that only holds an earlier one', () => {
    expect(generatedTextProblem('Бережіть себе і близьких', 150, ['Бережіть себе'])).toBeUndefined()
  })
})
