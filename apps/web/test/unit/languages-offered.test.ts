/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'

// French, German and Polish are offered to everyone since task 26.7, and the website's code is built with nothing set. A language added later is hidden
// by `PREVIEW_LANGUAGES` until its texts are written, tried here with these three named in preview by hand.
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

/** The website's code built as it is when `hidden` are in preview and not offered, as a language added later is until its texts are written. */
async function buildWithHidden(hidden: readonly string[]): Promise<{ proxy: Proxy; locales: Locales }> {
  let built: { proxy: Proxy; locales: Locales } | undefined
  await jest.isolateModulesAsync(async () => {
    const contracts = await import('@quaerentor/contracts')
    contracts.setPreviewLanguages(false, hidden as never)
    built = { proxy: (await import('../../src/proxy')).default, locales: await import('../../src/i18n/locales') }
  })
  if (built === undefined) throw new Error('the code was not built')
  return built
}

beforeAll(async () => {
  await jest.isolateModulesAsync(async () => {
    proxy = (await import('../../src/proxy')).default
    locales = await import('../../src/i18n/locales')
    messages = await import('../../src/i18n/messages')
  })
})

const visit = async (path: string, headers: Record<string, string> = {}): Promise<string | null> =>
  (await proxy(new NextRequest(`http://localhost:3000${path}`, { headers }))).headers.get('location')

describe('the languages of the website since task 26.7', () => {
  it('are six in the switch of the language, all of them written', () => {
    expect(locales.LOCALES).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
    expect(locales.WRITTEN_LOCALES).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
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

  it('have their own words, with every key of English, now that French, German and Polish are written (tasks 26.2 to 26.4)', () => {
    const english = messages.messages.en
    for (const [locale, word] of [
      ['fr', 'Langue'],
      ['de', 'Sprache'],
      ['pl', 'Język']
    ] as const) {
      expect(messages.messages[locale].Common.languageSwitch).toBe(word)
      expect(Object.keys(messages.messages[locale])).toEqual(Object.keys(english))
    }
  })
})

describe('a language in preview, as a language added later will be (task 26.1)', () => {
  it('is no page of the website, and a browser that asks for it opens Ukrainian', async () => {
    const hidden = await buildWithHidden(['fr', 'de', 'pl'])
    const hiddenVisit = async (path: string, headers: Record<string, string> = {}): Promise<string | null> =>
      (await hidden.proxy(new NextRequest(`http://localhost:3000${path}`, { headers }))).headers.get('location')

    expect(hidden.locales.LOCALES).toEqual(['uk', 'en', 'ru'])
    expect(await hiddenVisit('/', { 'accept-language': 'fr-FR,fr;q=0.9' })).toBe('http://localhost:3000/uk')
    expect(await hiddenVisit('/fr/docs')).not.toBeNull()
  })
})
