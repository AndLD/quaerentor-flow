import { BOT_LANGUAGE, type BotLanguage } from '@quaerentor/contracts'
import { CheckPostLanguage } from '../../../../../src/writing/application/language/check-post-language.js'
import { languageCheckInstruction } from '../../../../../src/writing/application/prompts.js'
import { languageRulesOf } from '../../../../../src/writing/domain/language-rules.js'
import { LanguageVerdict } from '../../../../../src/writing/domain/language-verdict.js'
import type { PostTemplate } from '../../../../../src/writing/domain/post-template.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'
import { anItem } from '../../../../support/writing/builders/item.js'

// The post check of a bot in French, German or Polish (task 26.6): the model's own answer tells English from the language, and Cyrillic letters are the only
// letters forbidden, since no Latin letter is one that these languages never use.

const template: PostTemplate = {
  header: { text: '{date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title} ({source})', style: 'plain', linked: 'title' }
}

/** A title in each language with no special letter that tells it, and one with a name that holds the letters of another. */
const TITLES: Readonly<Record<'fr' | 'de' | 'pl', { own: string; english: string; corrected: string; names: string }>> =
  {
    fr: {
      own: 'Le gouvernement annonce une nouvelle loi pour les familles',
      english: 'The government announces a new law for families',
      corrected: 'Le gouvernement annonce une nouvelle loi pour les familles',
      names: 'Müller et Škoda ouvrent une usine près de Łódź'
    },
    de: {
      own: 'Die Regierung hat ein neues Gesetz beschlossen',
      english: 'The government has passed a new law',
      corrected: 'Die Regierung hat ein neues Gesetz beschlossen',
      names: 'Café Zoë und Škoda eröffnen ein Werk bei Łódź'
    },
    pl: {
      own: 'Rząd ogłosił nowe przepisy dla rodzin',
      english: 'The government announced new rules for families',
      corrected: 'Rząd ogłosił nowe przepisy dla rodzin',
      names: 'Müller i Café Zoë otwierają fabrykę pod Paryżem'
    }
  }

const verdict = (ref: string, problems: string[] = [], corrected: string | null = null, inLanguage = true): object => ({
  ref,
  problems,
  corrected,
  inLanguage
})

function setUp(language: BotLanguage): { model: FakeLanguageModel; check: CheckPostLanguage } {
  const model = new FakeLanguageModel()
  const log = { info: () => undefined, warn: () => undefined }
  return { model, check: new CheckPostLanguage(model, languageRulesOf(language, []), log) }
}

describe.each([BOT_LANGUAGE.French, BOT_LANGUAGE.German, BOT_LANGUAGE.Polish] as const)(
  'the check of a post in %s',
  (language) => {
    const titles = TITLES[language]

    it('passes a title of the language, and one with names whose letters other languages use, with one request', async () => {
      const { model, check } = setUp(language)
      const own = anItem({ id: 'own', title: titles.own })
      const names = anItem({ id: 'names', title: titles.names })
      model.reply({ answer: { texts: [verdict('t1'), verdict('t2')] } })

      const result = await check.check('post', [own, names], template)

      expect(result).toMatchObject({ verdict: LanguageVerdict.Passed, items: [own, names], leftOut: [] })
      expect(model.requests).toHaveLength(1)
    })

    it('has the model put an English title into the language, and uses its correction', async () => {
      const { model, check } = setUp(language)
      const english = anItem({ id: 'en', title: titles.english })
      model.reply(
        { answer: { texts: [verdict('t1', ['English'], titles.corrected, false)] } },
        { answer: { texts: [verdict('t1')] } }
      )

      const result = await check.check('post', [english], template)

      expect(result).toMatchObject({ items: [{ title: titles.corrected }], leftOut: [] })
    })

    it('leaves out alone an item that stays English after both readings, and one with a Cyrillic letter whatever the model says', async () => {
      const { model, check } = setUp(language)
      const own = anItem({ id: 'own', title: titles.own })
      const english = anItem({ id: 'en', title: titles.english })
      const russian = anItem({ id: 'ru', title: 'Головні новини' })
      const still = verdict('t2', ['English'], null, false)
      const reply = { answer: { texts: [verdict('t1'), still, verdict('t3')] } }
      model.reply(reply, reply)

      const result = await check.check('post', [own, english, russian], template)

      expect(result).toMatchObject({ verdict: LanguageVerdict.Passed, items: [own], leftOut: ['en', 'ru'] })
    })

    it('names the language, the notes that its pack gives and the Cyrillic letters as the foreign ones, in the instruction', () => {
      const instruction = languageCheckInstruction(languageRulesOf(language, ['A note of the bot.']), 5)
      const { pack } = languageRulesOf(language, [])
      expect(instruction).toContain(`strictly in ${pack.name}`)
      expect(instruction).toContain('any Cyrillic letter')
      for (const note of pack.checkNotes) expect(instruction).toContain(note)
      expect(instruction).not.toContain('A note of the bot.')
    })
  }
)
