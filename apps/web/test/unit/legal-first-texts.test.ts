/**
 * @jest-environment node
 */
import { readLegalTextsInForce } from '../../src/lib/legal/read-legal'

jest.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: () => undefined }) }))

// A language that has not written the page yet (one added later, 26.1): Polish is made to have none here
jest.mock('../../src/lib/legal/legal-content', () => {
  const actual = jest.requireActual<typeof import('../../src/lib/legal/legal-content')>(
    '../../src/lib/legal/legal-content'
  )
  return {
    ...actual,
    ownLegalContent: (document: Parameters<typeof actual.ownLegalContent>[0], locale: string) =>
      locale === 'pl' ? undefined : actual.ownLegalContent(document, locale as 'uk')
  }
})

describe('the first version’s texts of a legal page, each language its own (26.5)', () => {
  it('leave out a language that has no text of its own, so that the editor starts it empty and borrows no other', async () => {
    globalThis.fetch = () => Promise.reject(new TypeError('fetch failed'))

    const texts = await readLegalTextsInForce('terms')

    expect(Object.keys(texts)).toEqual(['uk', 'en', 'ru', 'fr', 'de'])
    expect(texts).not.toHaveProperty('pl')
  })
})
