import { fileURLToPath } from 'node:url'
import { legacyConfiguration } from '../../../src/migration/application/legacy-configuration.js'
import { copyOf, sharedWith } from '../../../src/migration/application/copy-data.js'
import { copyValuesOf, CopyRefused, readLegacyExport, type CopyValues } from '../../../src/migration/index.js'

const EXPORT = fileURLToPath(new URL('../../fixtures/legacy-export', import.meta.url))
const data = readLegacyExport(EXPORT, `${EXPORT}/news-bot.env`)
const copy: CopyValues = {
  channel: '-1002000000000',
  botToken: '555555555:AAcopyBotTokenOfTheTest000000000000',
  geminiKey: 'AIzaCopyKeyOfTheTest00000000000000000000',
  tavilyKey: 'tvly-testkeyofthefixture000000'
}

describe('the values of the copy', () => {
  it('takes the names of the owner’s file as they are, Tavily empty when absent', () => {
    expect(
      copyValuesOf({ COPY_TELEGRAM_CHANNEL: '-1001234567', COPY_TELEGRAM_BOT_TOKEN: 't', COPY_GEMINI_API_KEY: 'g' })
    ).toEqual({ channel: '-1001234567', botToken: 't', geminiKey: 'g', tavilyKey: '' })
  })

  it('refuses a channel that is neither an id nor a username, without repeating it', () => {
    const file = { COPY_TELEGRAM_CHANNEL: 'AAsecret', COPY_TELEGRAM_BOT_TOKEN: 't', COPY_GEMINI_API_KEY: 'g' }

    expect(() => copyValuesOf(file)).toThrow(/COPY_TELEGRAM_CHANNEL must be a channel/)
    expect(() => copyValuesOf(file)).not.toThrow(/AAsecret/)
  })

  it('refuses a file that lacks what the copy needs, by the name alone', () => {
    expect(() => copyValuesOf({ COPY_TELEGRAM_BOT_TOKEN: 'secret-token-value' })).toThrow(
      /COPY_TELEGRAM_CHANNEL has no value[\s\S]*COPY_GEMINI_API_KEY has no value/
    )
  })
})

describe('what the copy would share with 0.1.0', () => {
  it('is nothing for a channel, a bot and a key of its own; the key of Tavily may be the same', () => {
    expect(sharedWith(data, copy)).toEqual([])
  })

  it.each([
    ['its channel, however written', { channel: ' @Owner_Channel ' }, 'COPY_TELEGRAM_CHANNEL'],
    ['its admin chat', { channel: '-1001' }, 'COPY_TELEGRAM_CHANNEL'],
    [
      'its publisher bot, with a new token',
      { botToken: '123456789:AAanotherTokenOfTheSameBot000000000' },
      'COPY_TELEGRAM_BOT_TOKEN'
    ],
    ['its admin bot', { botToken: '987654321:AAtestAdminTokenOfTheFixture0000000' }, 'COPY_TELEGRAM_BOT_TOKEN'],
    ['its key of Gemini', { geminiKey: 'AIzaTestKeyOfTheFixture00000000000000000' }, 'COPY_GEMINI_API_KEY']
  ])('names %s', (_case, changed, name) => {
    const problems = sharedWith(data, { ...copy, ...changed })

    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(name)
    expect(problems[0]).not.toMatch(/AA|AIza|@/)
  })

  it('cannot be checked without the publisher’s token and the channels of the export', () => {
    const bare = { ...data, environment: {} }

    expect(sharedWith(bare, copy).join(' ')).toContain('PUBLISHER_BOT_TOKEN or TELEGRAM_CHANNELS')
  })
})

describe('the data the copy takes', () => {
  it('has the copy’s channel, bot and keys in place of 0.1.0’s, and is paused', () => {
    const taken = copyOf(data, copy)

    expect(taken.environment).toMatchObject({
      TELEGRAM_CHANNELS: copy.channel,
      PUBLISHER_BOT_TOKEN: copy.botToken,
      GEMINI_API_KEY: copy.geminiKey,
      TAVILY_API_KEY: copy.tavilyKey
    })
    expect(taken.settings.schedulePaused).toBe(true)
    expect(taken.settings.sourceSwitches).toEqual(data.settings.sourceSwitches)
    expect(legacyConfiguration(taken).destinations.map(({ channel }) => channel)).toEqual([copy.channel])
  })

  it('switches Tavily off and Google News and the feeds on when the copy has no key of Tavily', () => {
    const configuration = legacyConfiguration(copyOf(data, { ...copy, tavilyKey: '' }))

    expect(configuration.sources.sources.map(({ kind, enabled }) => [kind, enabled])).toEqual([
      ['tavily', false],
      ['google-news-rss', true],
      ['rss', true]
    ])
  })

  it('refuses a copy without Tavily whose file has no other source', () => {
    const onlyTavily = {
      ...data,
      files: { ...data.files, sources: { sources: [{ id: 'tavily', kind: 'tavily' }] } }
    }

    expect(() => copyOf(onlyTavily, { ...copy, tavilyKey: '' })).toThrow(CopyRefused)
  })
})
