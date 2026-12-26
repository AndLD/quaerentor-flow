import {
  BOT_LANGUAGE,
  type BotLanguage,
  LIBRARY_ORDER,
  type LibraryOrder,
  type LibrarySearchInput,
  MAX_LIBRARY_SEARCH_LENGTH,
  MAX_LIBRARY_TAGS,
  MAX_TAG_LENGTH
} from '@quaerentor/contracts'

// The choice of a visitor in the bots library lives in the page's address (task 25.3), so that it can be shared and the way back keeps it.

/** The names of the choices in the address. */
export const LIBRARY_PARAM = { Text: 'q', Tag: 'tag', Language: 'language', Order: 'order', Page: 'page' } as const

/** The order the library opens in. */
export const DEFAULT_ORDER: LibraryOrder = LIBRARY_ORDER.Likes

/** What the address says, as the page keeps it. */
export interface LibraryState {
  readonly text: string
  readonly tags: readonly string[]
  readonly language: BotLanguage | undefined
  readonly order: LibraryOrder
  readonly page: number
}

export type SearchParams = Readonly<Record<string, string | readonly string[] | undefined>>

const first = (value: string | readonly string[] | undefined): string | undefined =>
  typeof value === 'string' ? value : value?.[0]

const all = (value: string | readonly string[] | undefined): readonly string[] =>
  value === undefined ? [] : typeof value === 'string' ? [value] : value

/** The choice an address holds; what is not a choice (an unknown order, a page that is no number) is left out, never an error. */
export function libraryStateOf(params: SearchParams): LibraryState {
  const text = (first(params[LIBRARY_PARAM.Text]) ?? '').trim().slice(0, MAX_LIBRARY_SEARCH_LENGTH)
  const tags = [
    ...new Set(
      all(params[LIBRARY_PARAM.Tag])
        .map((tag) => tag.trim().toLocaleLowerCase())
        .filter((tag) => tag !== '' && tag.length <= MAX_TAG_LENGTH)
    )
  ].slice(0, MAX_LIBRARY_TAGS)
  const language = Object.values(BOT_LANGUAGE).find((known) => known === first(params[LIBRARY_PARAM.Language]))
  const order = Object.values(LIBRARY_ORDER).find((known) => known === first(params[LIBRARY_PARAM.Order]))
  const page = Number(first(params[LIBRARY_PARAM.Page]))
  return {
    text,
    tags,
    language,
    order: order ?? DEFAULT_ORDER,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1
  }
}

/** What the API is asked. */
export const searchOf = ({ text, tags, language, order, page }: LibraryState): LibrarySearchInput => ({
  text,
  tags: [...tags],
  ...(language !== undefined && { language }),
  order,
  page
})

/** Whether the visitor chose anything: a search, a tag or a language (the order alone is no filter). */
export const isFiltered = ({ text, tags, language }: LibraryState): boolean =>
  text !== '' || tags.length > 0 || language !== undefined

/** How many choices the filters hold (I-215): the tags, the language, and the order when it is not the one the library opens with; the search text is no filter here, it has its own field. */
export const chosenCount = ({ tags, language, order }: LibraryState): number =>
  tags.length + (language === undefined ? 0 : 1) + (order === DEFAULT_ORDER ? 0 : 1)

/** The query of an address for a choice: only what differs from what the library opens with. */
export function queryOf(state: LibraryState): string {
  const query = new URLSearchParams()
  if (state.text !== '') query.set(LIBRARY_PARAM.Text, state.text)
  for (const tag of state.tags) query.append(LIBRARY_PARAM.Tag, tag)
  if (state.language !== undefined) query.set(LIBRARY_PARAM.Language, state.language)
  if (state.order !== DEFAULT_ORDER) query.set(LIBRARY_PARAM.Order, state.order)
  if (state.page > 1) query.set(LIBRARY_PARAM.Page, String(state.page))
  const text = query.toString()
  return text === '' ? '' : `?${text}`
}

/** The address of the library for a choice, without its language. A change of the choice starts again from the first page, unless it is a change of the page. */
export function libraryHref(state: LibraryState, change: Partial<LibraryState> = {}): string {
  const next = { ...state, page: 1, ...change }
  return `/bots-library${queryOf(next)}`
}

/** The state with a tag chosen when it was not, and taken away when it was. */
export function withTagToggled(state: LibraryState, tag: string): Partial<LibraryState> {
  return {
    tags: state.tags.includes(tag)
      ? state.tags.filter((known) => known !== tag)
      : [...state.tags, tag].slice(-MAX_LIBRARY_TAGS)
  }
}
