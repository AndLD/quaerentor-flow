import { editableSections } from '../../src/lib/site/editable-texts'

// A language that lacks a key that the other has: the messages' own test holds that none does, and the editor still shows the one it has
jest.mock('../../src/i18n/messages', () => ({
  messages: {
    uk: {
      Landing: {
        how: { title: 'Як', text: 'Текст', extra: 'Додаткове' },
        questions: { what: { question: 'Що?' } },
        more: { social: { title: 'С' } }
      },
      Site: { lead: 'Підзаголовок', title: 'Назва' },
      SocialProject: { lead: 'Вступ' }
    },
    en: { Landing: { how: { title: 'How', text: 'Text' } }, Site: { lead: 'Lead' }, SocialProject: { lead: 'Lead' } }
  }
}))

describe('the texts that an admin may edit (task 14.10)', () => {
  it('groups the entries of a block of a page, leaves out the questions and the social project’s card, and falls back to the other language', () => {
    expect(editableSections('landing')).toEqual([
      {
        name: 'Landing.how',
        entries: [
          { key: 'Landing.how.title', shipped: { uk: 'Як', en: 'How', ru: 'Як' } },
          { key: 'Landing.how.text', shipped: { uk: 'Текст', en: 'Text', ru: 'Текст' } },
          { key: 'Landing.how.extra', shipped: { uk: 'Додаткове', en: 'Додаткове', ru: 'Додаткове' } }
        ]
      },
      {
        name: 'Site.lead',
        entries: [{ key: 'Site.lead', shipped: { uk: 'Підзаголовок', en: 'Lead', ru: 'Підзаголовок' } }]
      }
    ])
    expect(editableSections('social-project')).toEqual([
      {
        name: 'SocialProject.lead',
        entries: [{ key: 'SocialProject.lead', shipped: { uk: 'Вступ', en: 'Lead', ru: 'Вступ' } }]
      }
    ])
  })
})
