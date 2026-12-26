/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { DEFAULT_LOCALE, LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import request from '../../src/i18n/request'
import proxy, { config } from '../../src/proxy'

// The server entry of next-intl runs inside React's server build only
// The proxy asks the API whether the website is under maintenance: it is not, here
jest.mock('../../src/lib/site/maintenance', () => ({
  ...jest.requireActual<object>('../../src/lib/site/maintenance'),
  readMaintenance: () => Promise.resolve({ status: 'off', startsAt: null, expectedEnd: null })
}))

jest.mock('next-intl/server', () => ({ getRequestConfig: (configure: unknown) => configure }))

const mockRootLocale = jest.fn<Promise<string | undefined>, []>()

jest.mock('next/root-params', () => ({ locale: () => mockRootLocale() }), { virtual: true })

const configure = request as unknown as () => Promise<{ locale: string; messages: unknown }>

function keys(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'string' ? [`${prefix}${key}`] : keys(child as object, `${prefix}${key}.`)
  )
}

async function visit(path: string, headers: Record<string, string> = {}): Promise<string | null> {
  return (await proxy(new NextRequest(`http://localhost:3000${path}`, { headers }))).headers.get('location')
}

describe('the languages of the website', () => {
  it('have the same message keys', () => {
    for (const locale of LOCALES) expect(keys(messages[locale])).toEqual(keys(messages[DEFAULT_LOCALE]))
  })

  it.each([
    ['en', 'en'],
    ['uk', 'uk'],
    ['ru', 'ru'],
    ['fr', 'fr'],
    ['de', 'de'],
    ['pl', 'pl'],
    ['ja', 'uk'],
    [undefined, 'uk']
  ])('serve the messages of %s as %s', async (requested, served) => {
    mockRootLocale.mockResolvedValue(requested)

    const result = await configure()

    expect(result.locale).toBe(served)
    expect(result.messages).toBe(messages[served as keyof typeof messages])
  })

  it('send `/` to Ukrainian, to the browser language and to the saved language first', async () => {
    expect(await visit('/')).toBe('http://localhost:3000/uk')
    expect(await visit('/', { 'accept-language': 'en-US,en;q=0.9' })).toBe('http://localhost:3000/en')
    expect(await visit('/', { 'accept-language': 'en', cookie: 'NEXT_LOCALE=uk' })).toBe('http://localhost:3000/uk')
  })

  it('open in Ukrainian for a browser set to Russian, and in Russian only by the person’s own choice (I-91)', async () => {
    expect(await visit('/', { 'accept-language': 'ru-RU,ru;q=0.9' })).toBe('http://localhost:3000/uk')
    expect(await visit('/', { 'accept-language': 'ru,en;q=0.5' })).toBe('http://localhost:3000/uk')
    expect(await visit('/', { 'accept-language': 'ru', cookie: 'NEXT_LOCALE=ru' })).toBe('http://localhost:3000/ru')
    expect(await visit('/ru')).toBeNull()
  })

  it('offer French, German and Polish to everyone since task 26.7: a browser in them opens in it', async () => {
    expect(LOCALES).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
    for (const [asked, language] of [
      ['fr-FR,fr;q=0.9', 'fr'],
      ['de-DE,de;q=0.9', 'de'],
      ['pl-PL,pl;q=0.9', 'pl']
    ] as const)
      expect(await visit('/', { 'accept-language': asked })).toBe(`http://localhost:3000/${language}`)
    expect(await visit('/fr/docs')).toBeNull()
    // An address in a language the website does not have is no page of it
    expect(await visit('/ja/docs')).not.toBeNull()
  })

  it('leave the API, the health checks and files alone', () => {
    const matcher = new RegExp(`^${config.matcher[0] ?? ''}$`)

    expect(matcher.test('/uk/app')).toBe(true)
    expect(matcher.test('/api/health')).toBe(false)
    expect(matcher.test('/health')).toBe(false)
    expect(matcher.test('/ready')).toBe(false)
    expect(matcher.test('/favicon.ico')).toBe(false)
  })
})
