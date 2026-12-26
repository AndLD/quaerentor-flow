import en from '../../src/messages/en.json'
import fr from '../../src/messages/fr.json'
import uk from '../../src/messages/uk.json'

type Texts = Record<string, string>

function flat(value: unknown, path = '', into: Texts = {}): Texts {
  if (typeof value === 'string') into[path] = value
  else if (typeof value === 'object' && value !== null)
    for (const [key, child] of Object.entries(value)) flat(child, path === '' ? key : `${path}.${key}`, into)
  return into
}

const french = flat(fr)
const english = flat(en)
const ukrainian = flat(uk)

/** The parts of a text that the typography of French leaves alone: placeholders, quoted braces, tags and addresses. */
const plain = (text: string): string => text.replace(/'\{[^'}]*\}'|\{[^{}]*\}|<[^<>]*>|https?:\/\/\S+/g, '')

describe('the French messages (task 26.2)', () => {
  it('hold every text that Ukrainian and English hold, and no other', () => {
    expect(Object.keys(french).sort()).toEqual(Object.keys(ukrainian).sort())
    expect(Object.keys(french).sort()).toEqual(Object.keys(english).sort())
  })

  it('have no empty text', () => {
    expect(Object.entries(french).filter(([, text]) => text.trim() === '')).toEqual([])
  })

  it('hold no English sentence: a text that is the English one is a name or a word that French shares', () => {
    const same = Object.entries(french)
      .filter(
        ([key, text]) =>
          text === english[key] &&
          plain(text)
            .split(/\s+/)
            .filter((word) => /\p{L}{3}/u.test(word)).length > 2
      )
      .map(([key]) => key)
    // two counts whose French words are the English ones (`# bot`, `# message`)
    expect(same.filter((key) => !['AdminBotsLibrary.found', 'Runs.review.count'].includes(key))).toEqual([])
  })

  it('put a narrow no-break space before ; : ? ! and no-break spaces inside « »', () => {
    const wrong = Object.entries(french)
      .filter(([, text]) => / [;:?!]|« | »|[^\u202f\s(][;?!]/.test(plain(text).replace(/&\w+;/g, '')))
      .map(([key]) => key)
    expect(wrong).toEqual([])
  })

  it('use the typographic apostrophe', () => {
    const straight = Object.entries(french)
      .filter(([, text]) => /\p{L}'\p{L}/u.test(text))
      .map(([key]) => key)
    expect(straight).toEqual([])
  })

  it('address the reader as « vous »', () => {
    const informal = Object.entries(french)
      .filter(([, text]) => /(?<!\p{L})(tu|ton|ta|tes|toi)(?!\p{L})/iu.test(plain(text)))
      .map(([key]) => key)
    expect(informal).toEqual([])
  })
})
