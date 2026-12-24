import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { USER_TAG_COLOURS } from '@quaerentor/contracts'
import { contrast } from '../support/contrast'

// The colours of the tags that the admins put on users (task 13.20), as globals.css gives them: the ink of a chip reaches AA (4.5:1) against its fill,
// and 3:1 (the bound of a part of an interface) against the page, the card and the muted fill, in the light and in the dark theme
const CSS = readFileSync(join(__dirname, '../../src/app/globals.css'), 'utf8')
const AA = 4.5
const BOUND = 3

type Pair = { fill: string; ink: string }

/** The `--tag-fill` and `--tag-ink` of each colour that a block of the stylesheet names. */
const pairsOf = (block: string): Map<string, Pair> => {
  const pairs = new Map<string, Pair>()
  for (const [, name = '', body = ''] of block.matchAll(/\[data-tag-colour='([a-z]+)'\]\s*\{([^}]*)\}/g)) {
    const fill = /--tag-fill:\s*(#[0-9a-fA-F]{6})/.exec(body)?.[1]
    const ink = /--tag-ink:\s*(#[0-9a-fA-F]{6})/.exec(body)?.[1]
    if (fill !== undefined && ink !== undefined) pairs.set(name, { fill, ink })
  }
  return pairs
}

const DARK_AT = CSS.indexOf('@media (prefers-color-scheme: dark) {\n  [data-tag-colour=')
const LIGHT = pairsOf(CSS.slice(0, DARK_AT))
const DARK = pairsOf(CSS.slice(DARK_AT, CSS.indexOf('\n}\n', DARK_AT)))

const surface = (block: string, name: string): string => {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1]
  if (value === undefined) throw new Error(`--${name} is not in the stylesheet`)
  return value
}
const rootLight = /:root \{([^}]*)\}/.exec(CSS)?.[1] ?? ''
const rootDark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(CSS)?.[1] ?? ''

const THEMES = [
  { name: 'light', pairs: LIGHT, surfaces: (token: string) => surface(rootLight, token) },
  { name: 'dark', pairs: DARK, surfaces: (token: string) => surface(rootDark + rootLight, token) }
]

describe('the colours of the tags of users', () => {
  it('are the colours of the contract, each given a fill and an ink in both themes and no other', () => {
    expect([...LIGHT.keys()].sort()).toEqual([...USER_TAG_COLOURS].sort())
    expect([...DARK.keys()].sort()).toEqual([...USER_TAG_COLOURS].sort())
  })

  describe.each(THEMES)('in the $name theme', ({ pairs, surfaces }) => {
    it.each(USER_TAG_COLOURS)('gives the ink of %s AA against its fill', (colour) => {
      const { fill, ink } = pairs.get(colour) ?? { fill: '#000000', ink: '#000000' }
      expect(contrast(ink, fill)).toBeGreaterThanOrEqual(AA)
    })

    it.each(USER_TAG_COLOURS)('sets the chip of %s off from the page, the card and the muted fill', (colour) => {
      const { ink } = pairs.get(colour) ?? { fill: '#000000', ink: '#000000' }
      for (const name of ['background', 'card', 'muted']) {
        expect(contrast(ink, surfaces(name))).toBeGreaterThanOrEqual(BOUND)
      }
    })

    it('gives no two colours the same fill and ink', () => {
      const seen = [...pairs.values()].map(({ fill, ink }) => `${fill}/${ink}`)
      expect(new Set(seen).size).toBe(seen.length)
    })
  })
})
