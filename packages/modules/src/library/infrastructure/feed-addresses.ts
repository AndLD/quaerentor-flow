import { BOT_LANGUAGE, type BotLanguage } from '@quaerentor/contracts'
import { normalizedAddress } from '../domain/library-entry.js'

// Where an outlet's feed may be (0.1.0's issue I-20): what its homepage names, the usual paths, and the names of an address in the language.
// Every address is in the library's form, so a feed that is not HTTPS is never asked for.

const LINK = /<link\b([^>]*)>/gi
const ANCHOR = /<a\b([^>]*)>/gi
const FEED_TYPE = /^application\/(?:rss|atom)\+xml$/i
/** The paths tried whatever the homepage says, and when it cannot be read. */
const USUAL_PATHS = ['/rss', '/feed', '/rss/all', '/rss/all.rss', '/rss.xml', '/feed.xml', '/xml/rss.xml'] as const
/** The most addresses taken from each kind of the homepage's links, so that a page full of them costs no more requests. */
const MAX_NAMED = 10
const FEED_WORD = /^(?:rss|feeds?|atom)$/i
const PATH_PARTS = /[/?&=]/
const NAME_WORDS = /[._-]/
/** A part of an address with more words is an article's name, not a feed's. */
const MAX_NAME_WORDS = 4
/** A feed of the readers' comments, which holds no items of its own. */
const COMMENTS = /comments/i
/** `rus` or `ru` as a word of a path or a query, and `ukr`, `uk` or `ua`. */
const RUSSIAN_NAME = /(?<=[/._=-])(rus|ru)(?=[/._&-]|$)/i
const UKRAINIAN_NAME = /(?<=[/._=-])(ukr|uk|ua)(?=[/._&-]|$)/i
const UKRAINIAN_NAMES: Readonly<Record<string, readonly string[]>> = { rus: ['ukr'], ru: ['uk', 'ua'] }
const RUSSIAN_NAMES: Readonly<Record<string, readonly string[]>> = { ukr: ['rus'], uk: ['ru'], ua: ['ru'] }
/** The section of a site in the language, where it keeps its copy of a feed. */
const SECTION: Readonly<Record<BotLanguage, { readonly path: string; readonly known: RegExp }>> = {
  [BOT_LANGUAGE.Ukrainian]: { path: '/uk', known: /^\/(?:uk|ua|ukr)(?:\/|$)/i },
  [BOT_LANGUAGE.English]: { path: '/en', known: /^\/(?:en|eng)(?:\/|$)/i },
  [BOT_LANGUAGE.Russian]: { path: '/ru', known: /^\/(?:ru|rus)(?:\/|$)/i },
  [BOT_LANGUAGE.French]: { path: '/fr', known: /^\/(?:fr|fra)(?:\/|$)/i },
  [BOT_LANGUAGE.German]: { path: '/de', known: /^\/(?:de|deu|ger)(?:\/|$)/i },
  [BOT_LANGUAGE.Polish]: { path: '/pl', known: /^\/(?:pl|pol)(?:\/|$)/i }
}

/** The addresses a search asks: those the homepage names, then those only guessed. */
export interface FeedAddresses {
  readonly named: readonly string[]
  readonly guessed: readonly string[]
}

const feedAddress = (url: URL): string | undefined => normalizedAddress('feed', url.href)

function attributeOf(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(attributes)
  return match?.[2]?.replace(/&amp;/g, '&')
}

/** The addresses that the elements of a page link to, with the attributes of each. */
function linksOf(html: string, element: RegExp, page: string): { readonly url: URL; readonly attributes: string }[] {
  return [...html.matchAll(element)].flatMap(([, attributes = '']) => {
    const href = attributeOf(attributes, 'href')
    const url = href === undefined ? null : URL.parse(href.trim(), page)
    return url === null ? [] : [{ url, attributes }]
  })
}

/** The addresses of the feeds a page names in its `<link rel="alternate">` of RSS or Atom, in its order. */
function alternateFeedsOf(html: string, page: string): URL[] {
  return linksOf(html, LINK, page)
    .filter(
      ({ attributes }) =>
        (attributeOf(attributes, 'rel')?.toLowerCase().split(/\s+/) ?? []).includes('alternate') &&
        FEED_TYPE.test((attributeOf(attributes, 'type') ?? '').trim())
    )
    .map(({ url }) => url)
}

function namesAFeed(url: URL): boolean {
  return `${url.pathname}${url.search}`.split(PATH_PARTS).some((part) => {
    const words = part.split(NAME_WORDS)
    return words.length <= MAX_NAME_WORDS && words.some((word) => FEED_WORD.test(word))
  })
}

/** The addresses of the ordinary links of a page to its own site that name a feed (`rss`, `feed`, `atom`), in its order. */
function linkedFeedsOf(html: string, page: string): URL[] {
  const site = new URL(page).host.replace(/^www\./, '')
  return linksOf(html, ANCHOR, page)
    .map(({ url }) => url)
    .filter((url) => (url.host === site || url.host.endsWith(`.${site}`)) && namesAFeed(url))
}

/** The same address under the names of the other language of the two: the Ukrainian ones of the `rus` or `ru` it holds, and the Russian ones of `ukr`, `uk` or `ua`. */
function otherNamesOf(address: string, language: BotLanguage): string[] {
  const url = new URL(address)
  const path = `${url.pathname}${url.search}`
  const [pattern, names] =
    language === BOT_LANGUAGE.Ukrainian ? [RUSSIAN_NAME, UKRAINIAN_NAMES] : [UKRAINIAN_NAME, RUSSIAN_NAMES]
  const word = pattern.exec(path)?.[1]?.toLowerCase() ?? ''
  return (names[word] ?? []).map((name) => new URL(path.replace(pattern, name), url).href)
}

/** The same address in the site's section of the language (`/uk`, `/en`); none for one already there. */
export function sectionOf(address: string, language: BotLanguage): string | undefined {
  const url = new URL(address)
  const { path, known } = SECTION[language]
  if (known.test(url.pathname)) return undefined
  url.pathname = `${path}${url.pathname}`
  return url.href
}

/** The addresses to ask for the feed of the site at `home`, each once; `html` is its homepage, absent when that could not be read. */
export function feedAddressesOf(html: string | undefined, home: string, language: BotLanguage): FeedAddresses {
  const unique = (urls: readonly URL[]): string[] => [
    ...new Set(urls.map(feedAddress).filter((address) => address !== undefined))
  ]
  const fromPage =
    html === undefined
      ? []
      : [
          ...unique(alternateFeedsOf(html, home)).slice(0, MAX_NAMED),
          ...unique(linkedFeedsOf(html, home)).slice(0, MAX_NAMED)
        ].filter((address) => !COMMENTS.test(new URL(address).pathname))
  const named = new Set(
    fromPage.flatMap((address) => [
      address,
      ...(language === BOT_LANGUAGE.Ukrainian || language === BOT_LANGUAGE.Russian
        ? otherNamesOf(address, language)
        : [])
    ])
  )
  const guessed = unique(USUAL_PATHS.map((path) => new URL(path, home))).filter((address) => !named.has(address))
  return { named: [...named], guessed }
}
