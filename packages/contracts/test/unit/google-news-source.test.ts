import {
  BOT_LANGUAGE,
  botSourcesSchema,
  FIRST_SEARCH_BUDGET,
  googleNewsSourceOf,
  SOURCE_KIND
} from '../../src/index.js'

describe('the keyless search of Google News that a new bot and a copy of a public bot start with', () => {
  it.each(Object.values(BOT_LANGUAGE))('is a valid source in the edition of %s, with the first budget', (language) => {
    const source = googleNewsSourceOf(language)

    expect(source).toMatchObject({ kind: SOURCE_KIND.GoogleNewsRss, enabled: true, ...FIRST_SEARCH_BUDGET })
    expect(botSourcesSchema.safeParse({ sources: [source] }).success).toBe(true)
  })

  it('reads the edition that the language names', () => {
    expect(googleNewsSourceOf(BOT_LANGUAGE.Ukrainian)).toMatchObject({ edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' } })
    expect(googleNewsSourceOf(BOT_LANGUAGE.Russian)).toMatchObject({ edition: { hl: 'ru', gl: 'UA', ceid: 'UA:ru' } })
  })

  it.each([
    [BOT_LANGUAGE.French, { hl: 'fr', gl: 'FR', ceid: 'FR:fr' }],
    [BOT_LANGUAGE.German, { hl: 'de', gl: 'DE', ceid: 'DE:de' }],
    [BOT_LANGUAGE.Polish, { hl: 'pl', gl: 'PL', ceid: 'PL:pl' }]
  ])('reads the edition of the country that %s is of (task 26.6)', (language, edition) => {
    expect(googleNewsSourceOf(language)).toMatchObject({ edition })
  })
})
