import { newDestinationOf } from '../../src/lib/bots/new-destination'
import { postDraftOf } from '../../src/lib/bots/post-draft'
import { hasServiceTextsOfAnother, withServiceTextsIn } from '../../src/lib/bots/service-texts'
import { richConfiguration } from './bot-fixture'

/** The draft of one channel whose template has these two texts. */
const draftOf = (header: string, summary: string): ReturnType<typeof postDraftOf>['destinations'] => {
  const { destinations } = postDraftOf({ ...richConfiguration, destinations: [newDestinationOf('@c', 'uk')] })
  return destinations.map((destination) => ({
    ...destination,
    template: {
      ...destination.template,
      header: { ...destination.template.header, text: header },
      summary: { ...destination.template.summary, text: summary }
    }
  }))
}

describe('the texts that the service gave a template', () => {
  it('are moved into the new language, the earlier English header too, and the user’s stay', () => {
    const [moved] = withServiceTextsIn(draftOf('📰 Головне за {date}', 'My own label'), 'en')

    expect(moved?.template.header.text).toBe('📰 Highlights of {date}')
    expect(moved?.template.summary.text).toBe('My own label')
    expect(withServiceTextsIn(draftOf('📰 The news of {date}', '⚠️ In short:'), 'uk')[0]?.template.header.text).toBe(
      '📰 Головне за {date}'
    )
  })

  it('are put into Russian from either language, and the summary that both Ukrainian and Russian write is not another language’s (I-92)', () => {
    const [moved] = withServiceTextsIn(draftOf('📰 Головне за {date}', '⚠️ Коротко:'), 'ru')

    expect(moved?.template.header.text).toBe('📰 Главное за {date}')
    expect(moved?.template.summary.text).toBe('⚠️ Коротко:')
    expect(withServiceTextsIn(draftOf('📰 Главное за {date}', '⚠️ Коротко:'), 'en')[0]?.template.header.text).toBe(
      '📰 Highlights of {date}'
    )
    expect(hasServiceTextsOfAnother(draftOf('📰 Главное за {date}', '⚠️ Коротко:'), 'ru')).toBe(false)
    expect(hasServiceTextsOfAnother(draftOf('📰 Головне за {date}', '⚠️ Коротко:'), 'ru')).toBe(true)
  })

  it('are told only while one of another language is left', () => {
    expect(hasServiceTextsOfAnother(draftOf('📰 Головне за {date}', '⚠️ Коротко:'), 'uk')).toBe(false)
    expect(hasServiceTextsOfAnother(draftOf('Mine', '⚠️ Коротко:'), 'en')).toBe(true)
    expect(hasServiceTextsOfAnother(draftOf('Mine', 'Mine too'), 'en')).toBe(false)
  })
})
