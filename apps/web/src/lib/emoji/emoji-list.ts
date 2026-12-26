import type { Locale } from '@/i18n/locales'

/** One emoji of the list: its name and search words in the language of the page, and its five skin tones when it has them. */
export interface EmojiEntry {
  readonly emoji: string
  readonly name: string
  readonly words: string
  /** The emoji in each of the five skin tones, light to dark; empty when the emoji has none. */
  readonly tones: readonly string[]
}

export interface EmojiGroup {
  readonly key: string
  readonly name: string
  readonly emoji: readonly EmojiEntry[]
}

/** The skin tone chosen for the emoji that have them: none, or 1 (light) to 5 (dark). */
export type SkinTone = 0 | 1 | 2 | 3 | 4 | 5

export const SKIN_TONES: readonly SkinTone[] = [0, 1, 2, 3, 4, 5]

/** A row of a list file: the emoji, its name, its search words and then the skin tones, which are left out when there are none. */
type EmojiRow = readonly [string, string, string, ...string[]]

/** The most results of a search that the picker shows. */
export const MAX_FOUND = 120

/** The lists are files of the website's own address (`public/emoji`), written by `npm run generate:emoji`. */
const listAddress = (locale: Locale): string => `/emoji/${locale}.json`

const loaded = new Map<Locale, Promise<readonly EmojiGroup[]>>()

const groupsOf = (file: {
  groups: readonly { key: string; name: string; emoji: readonly EmojiRow[] }[]
}): EmojiGroup[] =>
  file.groups.map(({ key, name, emoji }) => ({
    key,
    name,
    emoji: emoji.map(([character, label, words, ...tones]) => ({ emoji: character, name: label, words, tones }))
  }))

/** Loads the list of a language from the website, once for each language; a failed load is tried again at the next call. */
export function loadEmojiGroups(locale: Locale): Promise<readonly EmojiGroup[]> {
  const known = loaded.get(locale)
  if (known !== undefined) return known
  const request = fetch(listAddress(locale))
    .then((response) => {
      if (!response.ok) throw new Error(`The list of emoji answered ${String(response.status)}`)
      return response.json() as Promise<Parameters<typeof groupsOf>[0]>
    })
    .then(groupsOf)
  loaded.set(locale, request)
  request.catch(() => {
    loaded.delete(locale)
  })
  return request
}

/** The letters of Polish that a keyboard without them types as their plain ones: "żółw" is found by "zolw" (the "ł" has no mark to take off). */
const POLISH_PLAIN: Readonly<Record<string, string>> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z'
}

/**
 * Lower case, with the Russian "ё" as "е", the German "ß" as "ss", the letters of Polish as the plain ones and the accents and umlauts of the Latin
 * languages (é, ä, ö, ü, ...) taken off, so that a search finds a word however it is typed: "frohlich" finds "fröhlich", and "gruss" finds "Gruß". The
 * marks of a Cyrillic letter ("й", "ї") stay.
 */
const plain = (text: string): string =>
  text
    .toLocaleLowerCase()
    .replaceAll('ё', 'е')
    .replaceAll('ß', 'ss')
    .replace(/[ąćęłńóśźż]/g, (letter) => POLISH_PLAIN[letter] ?? letter)
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{Mn}+/gu, '$1')
    .normalize('NFC')

/** The emoji whose name or search words hold every word of the query, or that is the query itself (a pasted emoji). The first `MAX_FOUND`. */
export function searchEmoji(groups: readonly EmojiGroup[], query: string): readonly EmojiEntry[] {
  const typed = query.trim()
  if (typed === '') return []
  const wanted = plain(typed).split(/\s+/)
  const found: EmojiEntry[] = []
  for (const group of groups) {
    for (const entry of group.emoji) {
      const text = plain(`${entry.name} ${entry.words}`)
      if (entry.emoji === typed || wanted.every((word) => text.includes(word))) found.push(entry)
      if (found.length === MAX_FOUND) return found
    }
  }
  return found
}

/** The emoji in the skin tone, or as it is where it has none. */
export const withTone = (entry: EmojiEntry, tone: SkinTone): string =>
  tone === 0 ? entry.emoji : entry.tones[tone - 1] || entry.emoji

/** The emoji of a character, to give a name to a recent choice that the list may not hold. */
export const entryOfCharacter = (groups: readonly EmojiGroup[], character: string): EmojiEntry | undefined => {
  for (const group of groups) {
    const found = group.emoji.find((entry) => entry.emoji === character || entry.tones.includes(character))
    if (found !== undefined) return found
  }
  return undefined
}
