import type { BotStandingAccess, ContentKey, Limits, Permission } from '@quaerentor/contracts'
import { BOT_STANDING } from '@quaerentor/contracts'
import { ADMIN_GROUP_PARENT, adminPageAt, type AdminGroup, isOpenTo } from '@/lib/admin/pages'
import type { Messages } from '@/i18n/messages'
import {
  ADMIN_ENTRIES,
  CABINET_ENTRIES,
  type AdminEntry,
  type CabinetEntry,
  entryKey,
  type FinderEntry
} from './catalog'
import { BOT_SLOT, FINDER_AREA, type FinderAnswer, type FinderItem } from './types'

// The cut of the header's search lists on the server (I-246): what a user may open is decided here, from what the API says of them, and the texts of
// the entries go into the answer only after it. Nothing here asks the browser.

/** A bot of the user, and what the user is to it. */
export interface BotOfUser {
  readonly id: string
  readonly name: string
  readonly access: BotStandingAccess
}

/** What the cabinet's cut reads of the user and the service. */
export interface CabinetContext {
  readonly bots: readonly BotOfUser[]
  readonly limits: Limits
  /** The public content that an admin switched on. */
  readonly opened: ReadonlySet<ContentKey>
  readonly historyOpen: boolean
}

const RANK: Readonly<Record<BotStandingAccess, number>> = {
  [BOT_STANDING.Viewer]: 0,
  [BOT_STANDING.Editor]: 1,
  [BOT_STANDING.Manager]: 2,
  [BOT_STANDING.Owner]: 3
}

/** The admin entries that an admin who holds these permissions may open: those of their page, and those where a card asks for more. */
export function adminCut(held: readonly Permission[]): AdminEntry[] {
  return ADMIN_ENTRIES.filter(
    (entry) =>
      isOpenTo(adminPageAt(entry.page), held) &&
      (entry.also === undefined || entry.also.some((permission) => held.includes(permission)))
  )
}

/** An entry of the cabinet that the user may open, and for a bot's entry the places of the bots it is open in. */
export interface CabinetOpen {
  readonly entry: CabinetEntry
  readonly bots: readonly number[]
}

/** The cabinet entries that a user may open: by the service's switches and their plan, and for a bot's entry in the bots where their role is enough. */
export function cabinetCut(context: CabinetContext): CabinetOpen[] {
  const open: CabinetOpen[] = []
  for (const entry of CABINET_ENTRIES) {
    if (entry.opened !== undefined && !context.opened.has(entry.opened)) continue
    if (entry.plan !== undefined && context.limits[entry.plan] === 0) continue
    if (entry.history === true && !context.historyOpen) continue
    if (entry.bot !== true) {
      open.push({ entry, bots: [] })
      continue
    }
    const least = RANK[entry.role ?? BOT_STANDING.Viewer]
    const places = context.bots.flatMap((bot, place) => (RANK[bot.access] >= least ? [place] : []))
    if (places.length > 0) open.push({ entry, bots: places })
  }
  return open
}

interface EntryTexts {
  readonly name: string
  readonly text: string
  readonly words: string
}

/** The texts of the language, as the finder reads them: its own namespace, and the labels of the admin menu's groups. */
export type FinderMessages = Pick<Messages, 'Finder'> & { Admin: Pick<Messages['Admin'], 'groups'> }

const textsOf = (messages: FinderMessages, entry: FinderEntry): EntryTexts => {
  const found = (messages.Finder.entries as Readonly<Record<string, EntryTexts | undefined>>)[entryKey(entry)]
  if (found === undefined) throw new Error(`The search has no texts for the entry ${entryKey(entry)}`)
  return found
}

const hrefOf = (entry: FinderEntry): string => {
  const anchor = entry.anchor === undefined ? '' : `#${entry.anchor}`
  if (entry.area === FINDER_AREA.Admin) return `/admin${entry.page}${anchor}`
  if (entry.elsewhere !== undefined) return `${entry.elsewhere}${anchor}`
  return entry.bot === true ? `/app/bots/${BOT_SLOT}${entry.page}${anchor}` : `/app${entry.page}${anchor}`
}

/** The group of an admin page and the groups around it, from the widest in. */
const groupsOf = (group: AdminGroup | null): AdminGroup[] =>
  group === null ? [] : [...(ADMIN_GROUP_PARENT[group] === undefined ? [] : groupsOf(ADMIN_GROUP_PARENT[group])), group]

const belongsToBot = (entry: FinderEntry): boolean => entry.area === FINDER_AREA.Cabinet && entry.bot === true

function itemOf(
  entry: FinderEntry,
  messages: FinderMessages,
  pages: readonly FinderEntry[],
  bots?: readonly number[]
): FinderItem {
  const texts = textsOf(messages, entry)
  const head =
    entry.area === FINDER_AREA.Admin
      ? groupsOf(adminPageAt(entry.page).group).map((group) => messages.Admin.groups[group])
      : belongsToBot(entry)
        ? [messages.Finder.bot]
        : []
  // A card is under its page: the page's own entry says how the page is named here
  const page =
    entry.anchor === undefined
      ? undefined
      : pages.find(
          (known) =>
            known.anchor === undefined &&
            known.page === entry.page &&
            known.area === entry.area &&
            belongsToBot(known) === belongsToBot(entry)
        )
  const trail = [...head, ...(page === undefined ? [] : [textsOf(messages, page).name]), texts.name]
  return {
    name: texts.name,
    trail,
    text: texts.text,
    words: texts.words,
    href: hrefOf(entry),
    ...(bots === undefined ? {} : { bots })
  }
}

/** The answer for an admin: the entries of their permissions, with their texts. */
export function adminAnswer(held: readonly Permission[], messages: FinderMessages): FinderAnswer {
  return { items: adminCut(held).map((entry) => itemOf(entry, messages, ADMIN_ENTRIES)), bots: [] }
}

/** The answer for a user of the cabinet: the entries they may open, with their texts, and their bots by name. */
export function cabinetAnswer(context: CabinetContext, messages: FinderMessages): FinderAnswer {
  return {
    items: cabinetCut(context).map(({ entry, bots }) =>
      itemOf(entry, messages, CABINET_ENTRIES, entry.bot === true ? bots : undefined)
    ),
    bots: context.bots.map(({ id, name }) => ({ id, name }))
  }
}
