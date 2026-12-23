import { moved } from '../../src/components/admin/website/move'

describe('moving an entry of a list in the editor (task 14.10)', () => {
  it('moves it one place up or down, and leaves the list alone at its ends and past them', () => {
    const list = ['a', 'b', 'c']

    expect(moved(list, 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moved(list, 1, 1)).toEqual(['a', 'c', 'b'])
    expect(moved(list, 0, -1)).toBe(list)
    expect(moved(list, 2, 1)).toBe(list)
    expect(moved(list, 5, 1)).toBe(list)
    expect(list).toEqual(['a', 'b', 'c'])
  })
})
