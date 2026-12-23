import { clientMessages } from '../../src/i18n/client-messages'
import { messages } from '../../src/i18n/messages'

describe('what a browser is sent of the messages (task 14.14)', () => {
  it.each(['uk', 'en'] as const)(
    'leaves out the words of content that an admin can hide, in %s, and nothing else',
    (locale) => {
      const all = messages[locale]
      const sent = clientMessages(all)

      expect(sent).not.toHaveProperty('SocialProject')
      expect(sent.Landing.more).not.toHaveProperty('social')
      expect(JSON.stringify(sent)).not.toContain(all.Landing.more.social.title)
      expect(sent.Landing.more).toHaveProperty('docs')
      expect(Object.keys(sent).sort()).toEqual(
        Object.keys(all)
          .filter((name) => name !== 'SocialProject')
          .sort()
      )
      expect(Object.keys(sent.Landing.more).length).toBe(Object.keys(all.Landing.more).length - 1)
    }
  )
})
