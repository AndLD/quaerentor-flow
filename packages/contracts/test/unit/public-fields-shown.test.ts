import { PUBLIC_FIELDS, shownOf } from '../../src/bots/public-fields.js'

describe('the value of a level, as its shown fields hold it (I-193)', () => {
  it('keeps the fields that are on the list of the level, and drops the others and the absent ones', () => {
    const topic = { id: 'a', name: 'A', note: undefined, added: 'a field that no list names', parts: [] }

    expect(shownOf('topic', topic)).toEqual({ id: 'a', name: 'A', parts: [] })
    expect(Object.keys(shownOf('topic', topic))).not.toContain('note')
  })

  it('drops the hidden fields of the configuration: the channels, the review, the tags and the kept templates', () => {
    const configuration = Object.fromEntries(
      [...PUBLIC_FIELDS.configuration.shown, ...PUBLIC_FIELDS.configuration.hidden].map((key) => [key, key])
    )

    expect(Object.keys(shownOf('configuration', configuration)).sort()).toEqual(
      [...PUBLIC_FIELDS.configuration.shown].sort()
    )
  })
})
