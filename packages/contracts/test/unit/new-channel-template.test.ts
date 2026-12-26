import { destinationSchema } from '../../src/bots/bot-configuration.js'
import { newChannelTemplate } from '../../src/bots/new-channel-template.js'

describe("a new channel's template", () => {
  it('is one the configuration of a bot takes, in the language of its posts', () => {
    for (const [language, header] of [
      ['uk', '📰 Головне за {date}'],
      ['en', '📰 Highlights of {date}'],
      ['ru', '📰 Главное за {date}'],
      ['fr', "📰 L'essentiel du {date}"],
      ['de', '📰 Das Wichtigste vom {date}'],
      ['pl', '📰 Najważniejsze z {date}']
    ] as const) {
      const template = newChannelTemplate(language)

      expect(template.header.text).toBe(header)
      expect(destinationSchema.parse({ id: 'c', network: 'telegram', channel: '@channel', template }).template).toEqual(
        template
      )
    }
  })
})
