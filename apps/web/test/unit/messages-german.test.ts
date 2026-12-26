import { written } from '../../src/i18n/messages'

type Texts = Record<string, string>

function flat(value: unknown, path = '', into: Texts = {}): Texts {
  if (typeof value === 'string') into[path] = value
  else if (typeof value === 'object' && value !== null)
    for (const [key, child] of Object.entries(value)) flat(child, path === '' ? key : `${path}.${key}`, into)
  return into
}

const german = flat(written['de'])
const english = flat(written['en'])
const ukrainian = flat(written['uk'])

/** The words that joined the messages after the first translation (I-166, I-215, I-205 and 26.5): the German file must hold each. */
const LATER_WORDS = [
  'AdminWebsite.videos.title',
  'AdminWebsite.videos.lead',
  'Errors.fileRefused',
  'Errors.tooManyVideos',
  'Landing.intro.play',
  'PublicBot.settings.sourcesMore',
  'PublicBot.settings.sourcesFewer',
  'AdminLanguages.label',
  'AdminLanguages.empty',
  'AdminLanguages.optional',
  'AdminNotices.field',
  'AdminNotices.optionalHint',
  'AdminLegal.editor.optionalLanguage'
]

/** Later words whose German is the English word too. */
const SAME_AS_ENGLISH = new Set(['AdminLanguages.optional', 'AdminNotices.field'])

describe('the German messages (task 26.3)', () => {
  it('hold every text that Ukrainian and English hold, and no other', () => {
    expect(Object.keys(german).sort()).toEqual(Object.keys(ukrainian).sort())
    expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort())
  })

  it('hold no empty text', () => {
    expect(Object.entries(german).filter(([, text]) => text.trim() === '')).toEqual([])
  })

  it.each(LATER_WORDS)('hold the later word %s, written in German', (key) => {
    expect(german[key]).toBeDefined()
    if (!SAME_AS_ENGLISH.has(key)) expect(german[key]).not.toBe(english[key])
  })

  it('write the plural of “more sources” in the forms of German', () => {
    expect(german['PublicBot.settings.sourcesMore']).toMatch(/plural,\s*one\s*\{[^}]+\}\s*other\s*\{[^}]+\}/)
  })

  it('leave no sentence in English: a text equal to the English one is a name, a word or a placeholder', () => {
    const left = Object.entries(german)
      .filter(([key, text]) => text === english[key])
      .filter(([, text]) => {
        const rest = text.replace(/\{[^}]*\}/g, '')
        return /[.?!;]/.test(rest) || rest.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length > 4
      })
    expect(left).toEqual([])
  })

  it('use the formal address of Sie and no informal one', () => {
    const informal = Object.entries(german).filter(([, text]) =>
      /\b(du|dein|deine|deinen|deinem|deiner|dich|dir)\b/.test(text.replace(/\{[^}]*\}/g, ''))
    )
    expect(informal.map(([key]) => key)).toEqual([])
  })
})
