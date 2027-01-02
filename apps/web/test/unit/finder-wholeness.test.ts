import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { ADMIN_PAGES } from '../../src/lib/admin/pages'
import { ADMIN_ENTRIES, ALL_ENTRIES, CABINET_ENTRIES, entryKey, type FinderEntry } from '../../src/lib/finder/catalog'
import { FINDER_AREA } from '../../src/lib/finder/types'
import { written } from '../../src/i18n/messages'
import { WRITTEN_LOCALES } from '../../src/i18n/locales'

// The wholeness of the header's search (I-246): a page of the admin menu or of the cabinet that has no entry, an entry that leads to an anchor that
// its page does not have, and a text that is missing in a language, each fails here, so that a later page or switch is found by the search when it is built.
//
// To add an entry: write it in `src/lib/finder/catalog.ts`, put the `id` of its card on its page, and write `Finder.entries.<key>` (name, text, words) in
// the six message files; this test names what is still missing.

const SOURCE = join(__dirname, '../../src')
const APP = join(SOURCE, 'app/[locale]')

/** The paths of the pages under a folder, from the folder on, with each `[dynamic]` part as it is written. */
function pagesUnder(folder: string, from = folder): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name)
    if (statSync(path).isDirectory()) return pagesUnder(path, from)
    return name === 'page.tsx' ? [`/${relative(from, folder)}`.replace(/\/$/, '')] : []
  })
}

/**
 * Pages of the cabinet that no fixed link leads to: they need a token or an id of a thing that the search does not list (an invitation, a run, a version),
 * or they are a step of the first sign-in.
 */
const NO_FIXED_LINK = [
  '/invitations/[token]',
  '/reports/[reportId]',
  '/welcome',
  '/bots/[botId]/runs/[runId]',
  '/bots/[botId]/versions/[version]'
]

const pageEntries = (entries: readonly FinderEntry[]): FinderEntry[] =>
  entries.filter(({ anchor }) => anchor === undefined)
const belongsToBot = (entry: FinderEntry): boolean => entry.area === FINDER_AREA.Cabinet && entry.bot === true

describe('the entries of the header search are whole (I-246)', () => {
  it('has an entry for every page of the admin menu, and no entry for a page that the menu lacks', () => {
    const entered = pageEntries(ADMIN_ENTRIES).map(({ page }) => page)
    expect([...entered].sort()).toEqual(ADMIN_PAGES.map(({ path }) => path).sort())
    // A card stands on a page of the menu
    expect(
      ADMIN_ENTRIES.filter(({ anchor, page }) => anchor !== undefined && !entered.includes(page)).map(entryKey)
    ).toEqual([])
  })

  it('has an entry for every page of the cabinet that a fixed link leads to', () => {
    const found = pagesUnder(join(APP, 'app'))
      .filter((path) => !NO_FIXED_LINK.includes(path))
      .map((path) => {
        const bot = path.startsWith('/bots/[botId]')
        return { bot, page: bot ? path.slice('/bots/[botId]'.length) : path }
      })
    const entered = pageEntries(CABINET_ENTRIES)
      .filter((entry) => entry.area === FINDER_AREA.Cabinet && entry.elsewhere === undefined)
      .map((entry) => ({ bot: belongsToBot(entry), page: entry.page }))
    const key = ({ bot, page }: { bot: boolean; page: string }): string => `${bot ? 'bot' : 'cabinet'} ${page}`
    expect(entered.map(key).sort()).toEqual(found.map(key).sort())
  })

  it('has a page entry for every card, a key of its own for every entry, and a lasting anchor in English', () => {
    const keys = ALL_ENTRIES.map(entryKey)
    expect(new Set(keys).size).toBe(keys.length)
    const cards = ALL_ENTRIES.filter(({ anchor }) => anchor !== undefined)
    expect(cards.filter(({ anchor }) => !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(anchor ?? '')).map(entryKey)).toEqual([])
    const withoutPage = cards.filter(
      (card) =>
        !pageEntries(ALL_ENTRIES).some(
          (page) => page.area === card.area && page.page === card.page && belongsToBot(page) === belongsToBot(card)
        )
    )
    expect(withoutPage.map(entryKey)).toEqual([])
  })

  it('has the anchor of every card in the file that its entry names', () => {
    const wrong = ALL_ENTRIES.filter(({ anchor }) => anchor !== undefined).filter((entry) => {
      const file = join(SOURCE, entry.anchorIn ?? 'missing')
      return (
        !existsSync(file) ||
        !new RegExp(`(?:id=|[=:]\\s*)["']${entry.anchor ?? ''}["']`).test(readFileSync(file, 'utf8'))
      )
    })
    expect(wrong.map(entryKey)).toEqual([])
  })

  it.each(WRITTEN_LOCALES)(
    'has the name, the description and the words of every entry in %s, and no text of an entry that is gone',
    (locale) => {
      const texts = (written[locale].Finder?.entries ?? {}) as Record<
        string,
        Partial<Record<'name' | 'text' | 'words', string>> | undefined
      >
      const keys = ALL_ENTRIES.map(entryKey)
      const lacking = keys.flatMap((key) =>
        (['name', 'text', 'words'] as const)
          .filter((field) => !texts[key]?.[field]?.trim())
          .map((field) => `${key}.${field}`)
      )
      expect(lacking).toEqual([])
      expect(Object.keys(texts).sort()).toEqual([...keys].sort())
    }
  )
})
