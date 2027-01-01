import { match, type Span } from './match'
import { BOT_SLOT, type FinderAnswer, type FinderBot } from './types'

/** How many suggestions the list shows. */
export const SUGGESTIONS_SHOWN = 8

/** Added to the score of an entry of the bot whose page is open: its own settings come first. */
const OF_THE_OPEN_BOT = 1000

/** A suggestion as the list shows it: what to write, where it leads, or which bots to choose from when it leads to a bot's place and the page names none. */
export interface Suggestion {
  readonly key: string
  readonly name: string
  readonly trail: readonly string[]
  readonly marks: readonly Span[]
  /** Where it leads, or nothing while a bot must be chosen. */
  readonly href: string | null
  /** The bots to choose from, for a suggestion that has no `href` yet. */
  readonly choose: readonly FinderBot[]
  /** The link of the entry with the slot of a bot's id still in it. */
  readonly template: string
}

/** The page of a bot of the user, whose name the cabinet's search finds. */
export const botPath = (id: string): string => `/app/bots/${id}`

/** The path of a bot's place for the chosen bot. */
export const withBot = (href: string, botId: string): string => href.replace(BOT_SLOT, botId)

/**
 * The suggestions for what is typed, from the list that the server cut: matched here, in the browser, so that a letter sends nothing. On the page of a
 * bot its own settings come first; elsewhere a setting of a bot leads straight to the bot when there is one to go to, and asks which when there are
 * several. The names of the user's own bots are found too, under the label of the bots.
 */
export function suggest(
  answer: FinderAnswer,
  query: string,
  openBot: string | null,
  botsLabel: string,
  limit = SUGGESTIONS_SHOWN
): Suggestion[] {
  const found: { suggestion: Suggestion; score: number; order: number }[] = []
  answer.items.forEach((item, order) => {
    const hit = match(query, item)
    if (hit === null) return
    const places = (item.bots ?? []).flatMap((place) => {
      const bot = answer.bots[place]
      return bot === undefined ? [] : [bot]
    })
    const here = places.find(({ id }) => id === openBot)
    const only = places.length === 1 ? places[0] : undefined
    const target = here ?? only
    const base = { key: item.href, name: item.name, trail: item.trail, marks: hit.marks, template: item.href }
    const suggestion: Suggestion =
      item.bots === undefined
        ? { ...base, href: item.href, choose: [] }
        : target === undefined
          ? { ...base, href: null, choose: places }
          : { ...base, href: withBot(item.href, target.id), choose: [] }
    found.push({ suggestion, score: hit.score + (here === undefined ? 0 : OF_THE_OPEN_BOT), order })
  })
  answer.bots.forEach((bot, place) => {
    const hit = match(query, { name: bot.name, trail: [botsLabel], text: '', words: '' })
    if (hit === null) return
    found.push({
      suggestion: {
        key: bot.id,
        name: bot.name,
        trail: [botsLabel],
        marks: hit.marks,
        href: botPath(bot.id),
        choose: [],
        template: botPath(bot.id)
      },
      score: hit.score,
      order: answer.items.length + place
    })
  })
  return found
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .slice(0, limit)
    .map(({ suggestion }) => suggestion)
}
