import { ACCOUNT_ACCESS, BOT_STATE, DATA_EXPORT_FORMAT, PAUSE_REASON, type DataExport } from '@quaerentor/contracts'
import { LIBRARY_VISIBILITY } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { DataExportReader } from '../application/data-export-reader.js'

const iso = (at: Date): string => at.toISOString()
const isoOrNull = (at: Date | null): string | null => (at === null ? null : iso(at))

/** What a secret's row tells of it: the hint and the dates, never its record or the key that sealed it. */
const SECRET_TRACE = { hint: true, createdAt: true, updatedAt: true } as const

const oneOf = <Value extends string>(values: Readonly<Record<string, Value>>, found: string, otherwise: Value): Value =>
  Object.values(values).find((value) => value === found) ?? otherwise

/**
 * Reads what a user's export holds, from the tables of every module, in one repeatable-read transaction so that the file is one moment of
 * the store. Every query names the columns it takes: a record of a key or a token is never selected.
 */
export class PrismaDataExportReader implements DataExportReader {
  constructor(private readonly database: Database) {}

  read(userId: string, at: Date): Promise<DataExport> {
    return this.database.$transaction(
      async (transaction) => {
        const user = await transaction.user.findUniqueOrThrow({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            name: true,
            avatarKey: true,
            language: true,
            timeZone: true,
            plan: true,
            access: true,
            createdAt: true,
            limitOverride: true,
            apiKeys: { select: { provider: true, ...SECRET_TRACE }, orderBy: { provider: 'asc' } }
          }
        })
        const bots = await transaction.bot.findMany({
          where: { userId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            versions: { orderBy: { version: 'asc' } },
            secrets: { select: { destinationId: true, ...SECRET_TRACE }, orderBy: { destinationId: 'asc' } },
            requestSecrets: { select: { name: true, ...SECRET_TRACE }, orderBy: { name: 'asc' } },
            runs: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              include: { runCandidates: { orderBy: { position: 'asc' } } }
            }
          }
        })
        const ofBots = { botId: { in: bots.map(({ id }) => id) } }
        const newsItems = await transaction.newsItem.findMany({
          where: ofBots,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        })
        const posts = await transaction.writtenPost.findMany({
          where: ofBots,
          orderBy: [{ createdAt: 'asc' }, { runId: 'asc' }, { destinationId: 'asc' }]
        })
        const deliveries = await transaction.delivery.findMany({
          where: ofBots,
          orderBy: [{ createdAt: 'asc' }, { runId: 'asc' }, { destinationId: 'asc' }]
        })
        const library = await transaction.libraryEntry.findMany({
          where: { addedBy: userId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        })
        const { limitOverride } = user

        return {
          format: DATA_EXPORT_FORMAT,
          exportedAt: iso(at),
          profile: {
            id: user.id,
            email: user.email,
            name: user.name,
            hasAvatar: user.avatarKey !== null,
            language: user.language,
            timeZone: user.timeZone,
            plan: user.plan,
            access: oneOf(ACCOUNT_ACCESS, user.access, ACCOUNT_ACCESS.Active),
            createdAt: iso(user.createdAt),
            limitOverrides:
              limitOverride === null
                ? null
                : {
                    bots: limitOverride.bots,
                    topicsPerBot: limitOverride.topicsPerBot,
                    runsPer24Hours: limitOverride.runsPer24Hours,
                    fixedItemsPerBot: limitOverride.fixedItemsPerBot,
                    retentionDays: limitOverride.retentionDays
                  }
          },
          apiKeys: user.apiKeys.map(({ createdAt, updatedAt, ...key }) => ({
            ...key,
            createdAt: iso(createdAt),
            updatedAt: iso(updatedAt)
          })),
          bots: bots.map((bot) => ({
            id: bot.id,
            name: bot.name,
            state: oneOf(BOT_STATE, bot.state, BOT_STATE.Active),
            pauseReason: bot.pauseReason === null ? null : oneOf(PAUSE_REASON, bot.pauseReason, PAUSE_REASON.User),
            version: bot.version,
            createdAt: iso(bot.createdAt),
            updatedAt: iso(bot.updatedAt),
            deletedAt: isoOrNull(bot.deletedAt),
            versions: bot.versions.map(({ version, createdAt, configuration }) => ({
              version,
              createdAt: iso(createdAt),
              configuration: configuration
            })),
            destinationTokens: bot.secrets.map(({ createdAt, updatedAt, ...token }) => ({
              ...token,
              createdAt: iso(createdAt),
              updatedAt: iso(updatedAt)
            })),
            requestSecrets: bot.requestSecrets.map(({ createdAt, updatedAt, ...secret }) => ({
              ...secret,
              createdAt: iso(createdAt),
              updatedAt: iso(updatedAt)
            })),
            runs: bot.runs.map((run) => ({
              id: run.id,
              botVersion: run.botVersion,
              trigger: run.trigger,
              state: run.state,
              skipReason: run.skipReason,
              timeWindow:
                run.windowFrom === null || run.windowTo === null
                  ? null
                  : { from: iso(run.windowFrom), to: iso(run.windowTo) },
              stages: run.stages,
              createdAt: iso(run.createdAt),
              updatedAt: iso(run.updatedAt),
              candidates: run.runCandidates.map(
                ({ publishedAt, position, topicId, partId, query, title, link, source, summary, foundBy, fate }) => ({
                  position,
                  topicId,
                  partId,
                  query,
                  title,
                  link,
                  source,
                  summary,
                  publishedAt: iso(publishedAt),
                  foundBy,
                  fate
                })
              )
            })),
            newsItems: newsItems
              .filter((item) => item.botId === bot.id)
              .map(
                ({
                  id,
                  runId,
                  title,
                  link,
                  source,
                  summary,
                  publishedAt,
                  foundBy,
                  topicId,
                  partId,
                  importance,
                  createdAt
                }) => ({
                  id,
                  runId,
                  title,
                  link,
                  source,
                  summary,
                  publishedAt: iso(publishedAt),
                  foundBy,
                  topicId,
                  partId,
                  importance,
                  createdAt: iso(createdAt)
                })
              ),
            posts: posts
              .filter((post) => post.botId === bot.id)
              .map(({ runId, destinationId, blocks, media, generatedText, createdAt }) => ({
                runId,
                destinationId,
                blocks: blocks,
                media: media,
                generatedText,
                createdAt: iso(createdAt)
              })),
            deliveries: deliveries
              .filter((delivery) => delivery.botId === bot.id)
              .map(({ runId, destinationId, chat, messages, state, error, deliveredAt, deletedAt, createdAt }) => ({
                runId,
                destinationId,
                chat,
                messages: messages,
                state,
                error,
                deliveredAt: isoOrNull(deliveredAt),
                deletedAt: isoOrNull(deletedAt),
                createdAt: iso(createdAt)
              }))
          })),
          library: library.map(({ kind, address, name, visibility, tags, createdAt }) => ({
            kind,
            address,
            name,
            visibility: oneOf(LIBRARY_VISIBILITY, visibility, LIBRARY_VISIBILITY.Private),
            tags: tags,
            createdAt: iso(createdAt)
          }))
        }
      },
      { isolationLevel: 'RepeatableRead' }
    )
  }
}
