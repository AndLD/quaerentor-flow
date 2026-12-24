import { outletDomainOf } from './domain-names.js'

/** The ending of an address that belongs to Russia: `.ru`, `.su` and `.рф`, which a host carries as `xn--p1ai`. */
export const RUSSIA_ENDINGS: readonly string[] = ['ru', 'su', 'xn--p1ai']

/** An outlet of Russia under an ending that is not Russia's, with the plain fact it stands on and where that fact is written. No opinion. */
export interface OutletOfRussia {
  readonly domain: string
  readonly fact: string
  readonly source: string
}

/**
 * The outlets of Russia whose address does not end in `.ru`, `.su` or `.рф` (I-94). Each stands on where it belongs, never on what it says:
 * the country it is registered in, or names as its own. An outlet whose country could not be established is not here.
 */
export const OUTLETS_OF_RUSSIA: readonly OutletOfRussia[] = [
  {
    domain: 'eadaily.com',
    fact: 'A news agency that names Russia as its country, edited from Russia',
    source: 'https://eadaily.com/en/information/about'
  },
  {
    domain: 'rt.com',
    fact: 'The channel of the autonomous non-profit organisation TV-Novosti, Moscow, Russia',
    source: 'https://en.wikipedia.org/wiki/RT_(TV_network)'
  },
  {
    domain: 'tass.com',
    fact: 'The English edition of TASS, the news agency of Russia, Moscow',
    source: 'https://en.wikipedia.org/wiki/TASS'
  },
  {
    domain: 'sputnikglobe.com',
    fact: 'An edition of Sputnik, of the news agency Rossiya Segodnya, Moscow, Russia',
    source: 'https://en.wikipedia.org/wiki/Sputnik_(news_agency)'
  },
  {
    domain: 'sputniknews.com',
    fact: 'An edition of Sputnik, of the news agency Rossiya Segodnya, Moscow, Russia',
    source: 'https://en.wikipedia.org/wiki/Sputnik_(news_agency)'
  },
  {
    domain: 'rbth.com',
    fact: 'Russia Beyond, a project of the newspaper Rossiyskaya Gazeta, Moscow, Russia',
    source: 'https://en.wikipedia.org/wiki/Russia_Beyond'
  },
  {
    domain: 'ren.tv',
    fact: 'The television channel REN TV, Moscow, Russia',
    source: 'https://en.wikipedia.org/wiki/REN_TV'
  }
]

const OF_THE_LIST: readonly string[] = OUTLETS_OF_RUSSIA.map(({ domain }) => domain)

/** The last label of a host in the form addresses carry it: `рф` is `xn--p1ai`. */
function endingOf(host: string): string {
  const last = host.slice(host.lastIndexOf('.') + 1)
  return last === 'рф' ? 'xn--p1ai' : last
}

/**
 * Whether an address belongs to Russia (I-94): its ending is Russia's, or it is, or lies under, an outlet of the list. Where an outlet belongs
 * and nothing else: no outlet is judged, and the user's own word is not this function's to weigh.
 */
export function isOfRussia(host: string): boolean {
  const name = host
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '')
  if (RUSSIA_ENDINGS.includes(endingOf(name))) return true
  const domain = outletDomainOf(name)
  return OF_THE_LIST.includes(domain)
}
