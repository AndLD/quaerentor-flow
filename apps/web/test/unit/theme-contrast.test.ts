import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The theme's colours (I-148, I-165): white text on the primary fill, the primary used as a mark on the page, red text and green text reach WCAG AA (4.5:1 for text)
// in the light and in the dark theme, with the tokens as globals.css names them
const CSS = readFileSync(join(__dirname, '../../src/app/globals.css'), 'utf8')
const AA = 4.5

const blocks = (): { light: string; dark: string } => {
  const dark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(CSS)?.[1] ?? ''
  const light = /:root \{([^}]*)\}/.exec(CSS)?.[1] ?? ''
  return { light, dark }
}

const token = (block: string, name: string): string | undefined =>
  new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1]

const channel = (hex: string, from: number): number => {
  const value = parseInt(hex.slice(from, from + 2), 16) / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}
const luminance = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5)
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const themes = (): { name: string; get: (token: string) => string }[] => {
  const { light, dark } = blocks()
  const read =
    (...sources: string[]) =>
    (name: string): string => {
      for (const source of sources) {
        const value = token(source, name)
        if (value) return value
      }
      throw new Error(`--${name} is not in the stylesheet`)
    }
  return [
    { name: 'light', get: read(light) },
    { name: 'dark', get: read(dark, light) }
  ]
}

describe.each(themes())('the $name theme', ({ get }) => {
  it.each(['primary', 'primary-hover', 'destructive-fill'])('gives white text on --%s at AA', (fill) => {
    expect(contrast(get('primary-foreground'), get(fill))).toBeGreaterThanOrEqual(AA)
  })

  it.each(['background', 'card', 'accent'])('gives --primary-accent AA against --%s', (surface) => {
    expect(contrast(get('primary-accent'), get(surface))).toBeGreaterThanOrEqual(AA)
  })

  it.each(['background', 'card', 'muted'])('gives --destructive AA against --%s', (surface) => {
    expect(contrast(get('destructive'), get(surface))).toBeGreaterThanOrEqual(AA)
  })

  it.each(['background', 'card', 'muted'])('gives --success-text AA against --%s', (surface) => {
    expect(contrast(get('success-text'), get(surface))).toBeGreaterThanOrEqual(AA)
  })

  it('keeps the hover fill apart from the fill', () => {
    expect(get('primary-hover')).not.toBe(get('primary'))
  })
})
