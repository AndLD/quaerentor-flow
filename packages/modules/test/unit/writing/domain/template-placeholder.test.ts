import { placeholdersOf } from '../../../../src/writing/domain/template-placeholder.js'

describe('placeholdersOf', () => {
  it('lists the placeholders of a text in order', () => {
    expect(placeholdersOf('• {title} ({source}) {unknown}')).toEqual(['title', 'source', 'unknown'])
  })

  it('lists none in a plain text, and an empty one for {}', () => {
    expect(placeholdersOf('Новини')).toEqual([])
    expect(placeholdersOf('{}')).toEqual([''])
  })
})
