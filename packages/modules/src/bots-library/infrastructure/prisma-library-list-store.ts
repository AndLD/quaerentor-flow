import {
  BOT_LANGUAGE,
  type BotLanguage,
  DEFAULT_LANDING_SETTINGS,
  landingCapacityOf,
  type SiteLanguage
} from '@quaerentor/contracts'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'
import type { LibraryListStore, ListedBot, StoredCard } from '../application/library-list-store.js'
import { publicBotWhere } from './public-bot-where.js'
import { SNAPSHOT_SELECT, snapshotOf } from './snapshot-rows.js'
import { lastShownRuns } from './shown-runs.js'

const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

const languageOf = (language: string | null): BotLanguage | null =>
  Object.values(BOT_LANGUAGE).find((known) => known === language) ?? null

/** The words of a search that a tag may be: the whole text, and each of its words, in lower case. */
const tagsOf = (text: string): string[] => {
  const lower = text.toLocaleLowerCase().replace(/\s+/g, ' ')
  return [...new Set([lower, ...lower.split(' ')])].filter((word) => word !== '')
}

/** What a search of a text asks of a profile's public snapshot: its name or its description holds the text, or the text, or a word of it, is one of its tags. */
function searchOf(text: string): Prisma.BotProfileWhereInput {
  if (text === '') return {}
  const like = { contains: literal(text), mode: 'insensitive' } as const
  return {
    snapshots: {
      some: {
        status: SNAPSHOT_STATUS.Public,
        OR: [{ name: like }, { description: like }, { tagKeys: { hasSome: tagsOf(text) } }]
      }
    }
  }
}

/** The store of the list of the bots library, over the profiles that the one filter of when a bot is public lets through. */
export class PrismaLibraryListStore implements LibraryListStore {
  constructor(private readonly database: Database) {}

  async matching(text: string): Promise<ListedBot[]> {
    const rows = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, searchOf(text)] },
      select: {
        botId: true,
        promotedOrder: true,
        publishedAt: true,
        snapshots: { where: { status: SNAPSHOT_STATUS.Public }, select: { tagKeys: true, language: true } }
      }
    })
    return rows.flatMap((row) => {
      const snapshot = row.snapshots[0]
      return row.publishedAt === null || snapshot === undefined
        ? []
        : [
            {
              id: row.botId,
              promotedOrder: row.promotedOrder,
              publishedAt: row.publishedAt,
              tagKeys: snapshot.tagKeys,
              language: languageOf(snapshot.language)
            }
          ]
    })
  }

  async landing(language: SiteLanguage): Promise<string[]> {
    const row = await this.database.botLandingSettings.findUnique({
      where: { id: 1 },
      select: { shown: true, reserve: true }
    })
    const settings = row ?? DEFAULT_LANDING_SETTINGS
    // Only the places inside the two numbers count: a bot past them stays in the list, and is never shown. A bot of those places that is not public is skipped,
    // so the next one, in reserve, shows by itself; with no reserve a visitor sees one fewer
    const places = await this.database.botLandingBot.findMany({
      where: { language, profile: { bot: { deletedAt: null } } },
      orderBy: { position: 'asc' },
      take: landingCapacityOf(settings),
      select: { botId: true }
    })
    const seen = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, { botId: { in: places.map(({ botId }) => botId) } }] },
      select: { botId: true }
    })
    const publicIds = new Set(seen.map(({ botId }) => botId))
    return places
      .map(({ botId }) => botId)
      .filter((botId) => publicIds.has(botId))
      .slice(0, settings.shown)
  }

  async cards(botIds: readonly string[]): Promise<StoredCard[]> {
    const rows = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, { botId: { in: [...botIds] } }] },
      select: {
        botId: true,
        promotedOrder: true,
        snapshots: { where: { status: SNAPSHOT_STATUS.Public }, select: SNAPSHOT_SELECT }
      }
    })
    return rows.flatMap((row) =>
      // The public snapshot of a profile that the one rule lets through: at most one
      row.snapshots.map((snapshot) => ({
        id: row.botId,
        content: snapshotOf(snapshot).content,
        promoted: row.promotedOrder !== null
      }))
    )
  }

  lastRuns(botIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    // Only the runs made with published settings count (I-199)
    return lastShownRuns(this.database, botIds)
  }
}
