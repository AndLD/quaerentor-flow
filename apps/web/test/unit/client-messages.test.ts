import { clientMessages } from '../../src/i18n/client-messages'
import { messages } from '../../src/i18n/messages'

describe('what a browser is sent of the messages (task 14.14)', () => {
  it.each(['uk', 'en'] as const)(
    'leaves out the words of content that an admin can hide, in %s, and nothing else',
    (locale) => {
      const all = messages[locale]
      const sent = clientMessages(all)

      expect(sent).not.toHaveProperty('SocialProject')
      expect(sent).not.toHaveProperty('BotsLibrary')
      // The texts of the header search's entries go with the cut list that the server sends (I-246)
      expect(sent).not.toHaveProperty('Finder')
      expect(sent).toHaveProperty('FinderUi')
      expect(sent.Landing.more).not.toHaveProperty('social')
      expect(sent.Landing.more).not.toHaveProperty('library')
      expect(JSON.stringify(sent)).not.toContain(all.Landing.more.social.title)
      expect(JSON.stringify(sent)).not.toContain(all.Landing.more.library.text)
      expect(JSON.stringify(sent)).not.toContain(all.BotsLibrary.lead)
      // The words of a card are of no page's name, so that the preview of the cabinet and the landing page may use the card
      expect(sent).toHaveProperty('BotCard')
      expect(sent.Landing.more).toHaveProperty('docs')
      expect(Object.keys(sent).sort()).toEqual(
        Object.keys(all)
          .filter((name) => name !== 'SocialProject' && name !== 'BotsLibrary' && name !== 'Finder')
          .sort()
      )
      expect(Object.keys(sent.Landing.more).length).toBe(Object.keys(all.Landing.more).length - 2)
    }
  )
})
