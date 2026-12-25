import { BOT_LANGUAGE, type BotLanguage, COVER_COLOR, type CoverColor } from '@quaerentor/contracts'
import { LAST_RUN_STATES, LAST_RUN_TRIGGERS } from '@quaerentor/kernel'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import type { LibraryListStore, ListedBot, StoredCard } from '../application/library-list-store.js'
import { publicBotWhere } from './public-bot-where.js'

const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

const languageOf = (language: string | null): BotLanguage | null =>
  Object.values(BOT_LANGUAGE).find((known) => known === language) ?? null
const colorOf = (color: string | null): CoverColor | null =>
  Object.values(COVER_COLOR).find((known) => known === color) ?? null

/** The words of a search that a tag may be: the whole text, and each of its words, in lower case. */
const tagsOf = (text: string): string[] => {
  const lower = text.toLocaleLowerCase().replace(/\s+/g, ' ')
  return [...new Set([lower, ...lower.split(' ')])].filter((word) => word !== '')
}

/** What a search of a text asks of a profile: its bot's name or its description holds the text, or the text, or a word of it, is one of its tags. */
function searchOf(text: string): Prisma.BotProfileWhereInput {
  if (text === '') return {}
  const like = { contains: literal(text), mode: 'insensitive' } as const
  return { OR: [{ bot: { name: like } }, { description: like }, { bot: { tagKeys: { hasSome: tagsOf(text) } } }] }
}

interface LastRunRow {
  readonly bot_id: string
  readonly at: Date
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
        bot: { select: { tagKeys: true, language: true } }
      }
    })
    return rows.flatMap((row) =>
      row.publishedAt === null
        ? []
        : [
            {
              id: row.botId,
              promotedOrder: row.promotedOrder,
              publishedAt: row.publishedAt,
              tagKeys: row.bot.tagKeys,
              language: languageOf(row.bot.language)
            }
          ]
    )
  }

  async marked(limit: number): Promise<string[]> {
    const rows = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, { landingOrder: { not: null } }] },
      orderBy: [{ landingOrder: 'asc' }, { publishedAt: 'desc' }, { botId: 'asc' }],
      take: limit,
      select: { botId: true }
    })
    return rows.map(({ botId }) => botId)
  }

  async cards(botIds: readonly string[]): Promise<StoredCard[]> {
    const rows = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, { botId: { in: [...botIds] } }] },
      select: {
        botId: true,
        description: true,
        imageKey: true,
        coverImageKey: true,
        coverColor: true,
        promotedOrder: true,
        bot: {
          select: { name: true, versions: { orderBy: { version: 'desc' }, take: 1, select: { configuration: true } } }
        }
      }
    })
    return rows.flatMap((row) => {
      const configuration = row.bot.versions[0]?.configuration
      return configuration === undefined
        ? []
        : [
            {
              id: row.botId,
              name: row.bot.name,
              configuration,
              description: row.description,
              imageKey: row.imageKey,
              coverImageKey: row.coverImageKey,
              coverColor: colorOf(row.coverColor),
              promoted: row.promotedOrder !== null
            }
          ]
    })
  }

  async lastRuns(botIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    if (botIds.length === 0) return new Map()
    const rows = await this.database.$queryRaw<LastRunRow[]>`
      select r.bot_id, max(r.created_at) as at
      from runs r
      where r.bot_id = any(${[...botIds]}::uuid[]) and r.trigger = any(${[...LAST_RUN_TRIGGERS]}) and r.state = any(${[...LAST_RUN_STATES]})
      group by r.bot_id`
    return new Map(rows.map(({ bot_id: id, at }) => [id, at]))
  }
}
