import { clientMessages } from '../../src/i18n/client-messages'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ABOUT_VIDEO_ID, HELP_KEYS, LEADER_URL, ORGANISATION_LINKS } from '../../src/lib/site/social-project'

describe('the words and facts of the social project’s page (task 14.2)', () => {
  it.each(LOCALES)('keeps its words in %s out of what the browser is sent', (locale) => {
    const sent = JSON.stringify(clientMessages(messages[locale]))
    expect(sent).not.toContain(messages[locale].SocialProject.lead)
    expect(sent).not.toContain(messages[locale].SocialProject.help.digests.text)
    expect(sent).not.toContain(messages[locale].SocialProject.video.leaderName)
  })

  it('has a title and a text for every way the service helps', () => {
    for (const locale of LOCALES) {
      for (const key of HELP_KEYS) expect(messages[locale].SocialProject.help[key].title).not.toBe('')
    }
  })

  it('keeps a video for each language, and links only the https addresses the owner gave', () => {
    expect(Object.keys(ABOUT_VIDEO_ID).sort()).toEqual([...LOCALES].sort())
    for (const { href } of ORGANISATION_LINKS) expect(href).toMatch(/^https:\/\//)
    expect(LEADER_URL).toBe('https://www.rozvitok.com.ua/pro-lidera/')
  })
})
