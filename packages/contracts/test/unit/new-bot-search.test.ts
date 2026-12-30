import {
  bingNewsSourceOf,
  BOT_LANGUAGE,
  DEFAULT_NEW_BOT_SEARCH,
  googleNewsSourceOf,
  LAST_SEARCH_SERVICE,
  newBotSearchSchema,
  startingSearchSourcesOf
} from '../../src/index.js'

describe('the search services that a new bot starts with (28.7)', () => {
  it('starts with Google News on and Bing News off, and takes any pair that has one on', () => {
    expect(DEFAULT_NEW_BOT_SEARCH).toEqual({ googleNews: true, bingNews: false })
    for (const pair of [
      { googleNews: true, bingNews: false },
      { googleNews: false, bingNews: true },
      { googleNews: true, bingNews: true }
    ]) {
      expect(newBotSearchSchema.parse(pair)).toEqual(pair)
    }
  })

  it('refuses a pair with none on, with the reason, and a pair that is not two switches', () => {
    const refused = newBotSearchSchema.safeParse({ googleNews: false, bingNews: false })

    expect(refused.success).toBe(false)
    expect(refused.error?.issues.map(({ message }) => message)).toEqual([LAST_SEARCH_SERVICE])
    for (const bad of [{ googleNews: true }, { googleNews: 'yes', bingNews: false }, {}, null]) {
      expect(newBotSearchSchema.safeParse(bad).success).toBe(false)
    }
    expect(newBotSearchSchema.safeParse({ googleNews: true, bingNews: false, tavily: true }).success).toBe(false)
  })

  it.each(Object.values(BOT_LANGUAGE))(
    'puts both services in the card of a bot in %s, each on or off as chosen, Google News first',
    (language) => {
      expect(startingSearchSourcesOf(language, { googleNews: true, bingNews: false })).toEqual([
        googleNewsSourceOf(language),
        { ...bingNewsSourceOf(language), enabled: false }
      ])
      expect(startingSearchSourcesOf(language, { googleNews: false, bingNews: true })).toEqual([
        { ...googleNewsSourceOf(language), enabled: false },
        bingNewsSourceOf(language)
      ])
    }
  )
})
