import { COMPUTER_PLAYER_BEFOREHAND, PLAYER_RATIO, phonePlayerBeforehand, playersOf } from '../../src/index.js'

describe('the player of the intro video (I-230)', () => {
  describe('the one chosen beforehand for a phone', () => {
    it.each([
      ['9:16', { width: 1080, height: 1920 }, 'tall'],
      ['1:1', { width: 1080, height: 1080 }, 'square'],
      ['16:9', { width: 1920, height: 1080 }, 'wide'],
      ['4:5', { width: 1080, height: 1350 }, 'square'],
      ['4:3, as near the square as the wide one, which is not square', { width: 1440, height: 1080 }, 'wide'],
      ['3:4, as near the square as the tall one, which is not square', { width: 1080, height: 1440 }, 'tall'],
      ['a video a little wider than the square', { width: 1100, height: 1000 }, 'square'],
      ['a video a little wider than 4:3', { width: 1441, height: 1080 }, 'wide'],
      ['a video a little narrower than 3:4', { width: 1079, height: 1440 }, 'tall'],
      ['a video narrower than 9:16', { width: 500, height: 1920 }, 'tall'],
      ['a video wider than 16:9', { width: 3000, height: 1000 }, 'wide'],
      ['3:2', { width: 1620, height: 1080 }, 'wide'],
      ['2:3', { width: 1080, height: 1620 }, 'tall']
    ] as const)('is the nearest of the three for %s', (_name, shape, expected) => {
      expect(phonePlayerBeforehand(shape)).toBe(expected)
    })

    it('is horizontal where the shape is not known', () => {
      expect(phonePlayerBeforehand(null)).toBe('wide')
    })
  })

  describe('the two players of a video', () => {
    const video = { shape: { width: 1080, height: 1920 }, computerPlayer: null, phonePlayer: null } as const

    it('are horizontal on a computer whatever the video is, and nearest on a phone, where nobody chose', () => {
      expect(COMPUTER_PLAYER_BEFOREHAND).toBe('wide')
      expect(playersOf(video)).toEqual({ computer: 'wide', phone: 'tall' })
      expect(playersOf({ ...video, shape: null })).toEqual({ computer: 'wide', phone: 'wide' })
    })

    it('are what an admin chose, each apart from the other', () => {
      expect(playersOf({ ...video, computerPlayer: 'tall' })).toEqual({ computer: 'tall', phone: 'tall' })
      expect(playersOf({ ...video, phonePlayer: 'square' })).toEqual({ computer: 'wide', phone: 'square' })
      expect(playersOf({ ...video, computerPlayer: 'square', phonePlayer: 'wide' })).toEqual({
        computer: 'square',
        phone: 'wide'
      })
    })

    it('follow the video that replaces another where nobody chose, and keep what was chosen', () => {
      const square = { width: 1000, height: 1000 }

      expect(playersOf({ ...video, shape: square }).phone).toBe('square')
      expect(playersOf({ ...video, shape: square, phonePlayer: 'tall' }).phone).toBe('tall')
    })
  })

  it('has the ratio of each shape', () => {
    expect(PLAYER_RATIO).toEqual({ wide: 16 / 9, tall: 9 / 16, square: 1 })
  })
})
