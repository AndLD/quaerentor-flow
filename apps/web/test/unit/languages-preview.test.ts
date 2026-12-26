/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'

// French, German and Polish are offered where `NEXT_PUBLIC_PREVIEW_LANGUAGES` is `true` at the build (task 26.1): the development and the tests
// of the tasks that write them. This file builds the website's code with it set, as a developer's machine does.
jest.mock('../../src/lib/site/maintenance', () => ({
  ...jest.requireActual<object>('../../src/lib/site/maintenance'),
  readMaintenance: () => Promise.resolve({ status: 'off', startsAt: null, expectedEnd: null })
}))

type Proxy = (request: NextRequest) => Promise<Response>
type Locales = typeof import('../../src/i18n/locales')
type Messages = typeof import('../../src/i18n/messages')

let proxy: Proxy
let locales: Locales
let messages: Messages

beforeAll(async () => {
  process.env['NEXT_PUBLIC_PREVIEW_LANGUAGES'] = 'true'
  await jest.isolateModulesAsync(async () => {
    proxy = (await import('../../src/proxy')).default
    locales = await import('../../src/i18n/locales')
    messages = await import('../../src/i18n/messages')
  })
})

afterAll(() => {
  delete process.env['NEXT_PUBLIC_PREVIEW_LANGUAGES']
})

const visit = async (path: string, headers: Record<string, string> = {}): Promise<string | null> =>
  (await proxy(new NextRequest(`http://localhost:3000${path}`, { headers }))).headers.get('location')

describe('the languages in preview (task 26.1)', () => {
  it('are in the switch of the language, after the three of everyone', () => {
    expect(locales.LOCALES).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
    expect(locales.WRITTEN_LOCALES).toEqual(['uk', 'en', 'ru'])
    expect(Object.keys(locales.LOCALE_NAMES)).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
  })

  it.each([
    ['fr-FR,fr;q=0.9,en;q=0.5', 'fr'],
    ['de-AT,de;q=0.9', 'de'],
    ['pl', 'pl'],
    ['en-GB,en;q=0.8', 'en'],
    ['uk-UA,uk;q=0.9', 'uk'],
    ['ru-RU,ru;q=0.9', 'uk'],
    ['ja-JP', 'uk']
  ])('open the website for a browser that asks for %s in %s', async (asked, opened) => {
    expect(await visit('/', { 'accept-language': asked })).toBe(`http://localhost:3000/${opened}`)
  })

  it('open in the language of an address and of the person’s own choice', async () => {
    expect(await visit('/fr')).toBeNull()
    expect(await visit('/', { 'accept-language': 'en', cookie: 'NEXT_LOCALE=pl' })).toBe('http://localhost:3000/pl')
  })

  it('have texts in English until their own are written: a text that a language lacks is English, and one it has is its own', () => {
    const german = messages.messages.de
    const english = messages.messages.en
    expect(german.Common.languageSwitch).toBe(english.Common.languageSwitch)
    expect(Object.keys(german)).toEqual(Object.keys(english))
    // French is written (task 26.2): its own words, with every key of English
    expect(messages.messages.fr.Common.languageSwitch).toBe('Langue')
    expect(Object.keys(messages.messages.fr)).toEqual(Object.keys(english))
  })
})
