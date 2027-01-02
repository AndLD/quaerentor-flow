import { storedSourcesOf } from '../../bot-versions/index.js'
import {
  AVATAR_CONTENT_TYPE,
  DATA_EXPORT_FORMAT,
  type DataExport,
  reportAuthorSchema,
  reportKindSchema,
  reportStatusSchema,
  UNLIMITED
} from '@quaerentor/contracts'
import { ACCEPTED_LEGAL_COLUMNS, acceptedLegalOf, type FileStorage } from '../../accounts/index.js'
import { maskEmail } from '../../bot-invitations/index.js'
import type { Database } from '../../database/index.js'
import type { BotChannelPress, BotProfile } from '../../generated/prisma/client.js'
import { chosenOf } from '../../bots-library/index.js'
import type { DataExportReader } from '../application/data-export-reader.js'
import { LONG_TRANSACTION } from './long-transaction.js'

const iso = (at: Date): string => at.toISOString()
/** A limit an admin raised for the user: its number, `unlimited`, or none where the plan's own stands. */
const raised = <Name extends string>(
  row: { readonly unlimited: readonly string[] } & Record<Name, number | null>,
  name: Name
): number | typeof UNLIMITED | null => (row.unlimited.includes(name) ? UNLIMITED : row[name])
/** What a guest is called to the owner of the bot: the name they gave, else their address masked. */
const labelOf = (user: { name: string | null; email: string | null }): string =>
  user.name !== null && user.name.trim() !== '' ? user.name : user.email === null ? '?' : maskEmail(user.email)
const isoOrNull = (at: Date | null): string | null => (at === null ? null : iso(at))

/** How many pictures of the reports are read from the storage at once. */
const PICTURES_AT_ONCE = 4

/** What a secret's row tells of it: the hint and the dates, never its record or the key that sealed it. */
const SECRET_TRACE = { hint: true, createdAt: true, updatedAt: true } as const

/** What an admin's event names of other people: their ids and those of their bots and runs. */
const OTHERS_IDS = ['userId', 'botId', 'runId']

/** The parameters of a notification as the export gives them: an admin's event names no one else's id. */
const ownParams = (kind: string, params: Record<string, string | number>): Record<string, string | number> =>
  kind.startsWith('admin.')
    ? Object.fromEntries(Object.entries(params).filter(([name]) => !OTHERS_IDS.includes(name)))
    : params

/** A bot's public profile as the export gives it: what the user set and what they were told of; the pictures only as a yes or no, and no rule of the review. */
const exportedProfile = (
  botId: string,
  profile: BotProfile & { landing: readonly unknown[] },
  presses: readonly BotChannelPress[]
): NonNullable<DataExport['botProfiles']>[number] => ({
  botId,
  published: profile.published,
  publishedAt: isoOrNull(profile.publishedAt),
  anonymous: profile.anonymous,
  description: profile.description,
  hasImage: profile.imageKey !== null,
  hasCoverImage: profile.coverImageKey !== null,
  coverColor: profile.coverColor,
  blockedAt: isoOrNull(profile.blockedAt),
  blockedReason: profile.blockedReason,
  promoted: profile.promotedOrder !== null,
  // In a list of the landing page, whatever its language (I-234)
  onLandingPage: profile.landing.length > 0,
  review: profile.review,
  reviewReason: profile.reviewReason,
  reviewAskedAt: isoOrNull(profile.reviewAskedAt),
  reviewedAt: isoOrNull(profile.reviewedAt),
  ...(chosenOf(profile.channels).length > 0 && {
    channels: chosenOf(profile.channels).map(({ destinationId, name, link }) => ({ destinationId, name, link }))
  }),
  ...(presses.length > 0 && {
    channelPresses: presses.map(({ destinationId, day, presses: count }) => ({
      destinationId,
      day: day.toISOString().slice(0, 10),
      presses: count
    }))
  })
})

/**
 * Reads what a user's export holds, from the tables of every module, in one repeatable-read transaction so that the file is one moment of
 * the store. Every query names the columns it takes: a record of a key or a token is never selected.
 */
export class PrismaDataExportReader implements DataExportReader {
  /** The files give the pictures of the user's reports; without them (no storage) the pictures are in the file as missing, with their place. */
  constructor(
    private readonly database: Database,
    private readonly files: Pick<FileStorage, 'get'> = { get: () => Promise.resolve(null) }
  ) {}

  async read(userId: string, at: Date): Promise<DataExport> {
    // The keys of the pictures of the reports, in the order the file holds them: the files are read after the transaction, which holds no connection while the storage answers
    const pictureKeys: string[] = []
    const data = await this.readRows(userId, at, pictureKeys)
    if (data.supportReports === undefined) return data
    const bytes = await this.picturesOf(pictureKeys)
    let next = 0
    for (const report of data.supportReports) {
      for (const message of report.messages) {
        for (const picture of message.pictures) picture.data = bytes[next++] ?? null
      }
    }
    return data
  }

  private readRows(userId: string, at: Date, pictureKeys: string[]): Promise<DataExport> {
    return this.database.$transaction(
      async (transaction) => {
        const user = await transaction.user.findUniqueOrThrow({
          where: { id: userId },
          select: {
            id: true,
            telegramChat: { select: { chatId: true, name: true, joinedAt: true } },
            userTelegramBots: {
              orderBy: { createdAt: 'asc' },
              select: { username: true, name: true, kind: true, hint: true, createdAt: true }
            },
            testResidence: { select: { outside: true, answeredAt: true } },
            testWait: { select: { askedAt: true } },
            botIdeas: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, sentence: true } },
            topicJudgements: {
              orderBy: { createdAt: 'asc' },
              select: { createdAt: true, refused: true, kind: true, topic: true, reportedAt: true }
            },
            testClosure: { select: { closedAt: true } },
            serviceKeyUser: { select: { enabledAt: true } },
            legalAcceptances: {
              orderBy: [{ acceptedAt: 'asc' }, { document: 'asc' }, { id: 'asc' }],
              select: ACCEPTED_LEGAL_COLUMNS
            },
            userTags: { select: { createdAt: true, tag: { select: { title: true, colour: true } } } },
            setupMarks: { orderBy: [{ at: 'asc' }, { step: 'asc' }], select: { step: true, at: true } },
            setupReminders: { orderBy: [{ at: 'asc' }, { kind: 'asc' }], select: { kind: true, at: true } },
            botLikes: { orderBy: [{ createdAt: 'asc' }, { botId: 'asc' }], select: { botId: true, createdAt: true } },
            botCopies: {
              orderBy: [{ createdAt: 'asc' }, { copyBotId: 'asc' }],
              select: { copyBotId: true, sourceBotId: true, createdAt: true }
            },
            mayPublish: true,
            publishDeniedReason: true,
            email: true,
            name: true,
            avatarKey: true,
            language: true,
            timeZone: true,
            plan: true,
            access: true,
            onboardingDone: true,
            tourDone: true,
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
            draft: true,
            profile: { include: { landing: { select: { botId: true } } } },
            channelPresses: { orderBy: [{ destinationId: 'asc' }, { day: 'asc' }] },
            secrets: { select: { destinationId: true, ...SECRET_TRACE }, orderBy: { destinationId: 'asc' } },
            requestSecrets: { select: { name: true, ...SECRET_TRACE }, orderBy: { name: 'asc' } },
            apiKeys: { select: { provider: true, ...SECRET_TRACE }, orderBy: { provider: 'asc' } },
            runs: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              include: { runCandidates: { orderBy: { position: 'asc' } } }
            }
          }
        })
        const ofBots = { botId: { in: bots.map(({ id }) => id) } }
        const items = await transaction.item.findMany({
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
        const notifications = await transaction.notification.findMany({
          where: { userId },
          orderBy: [{ at: 'asc' }, { id: 'asc' }],
          select: { kind: true, params: true, at: true, readAt: true }
        })
        // The user's reports to the support (task 18.2), with the conversation; the admin who handles one is not named, and no admin is in a message
        const reports = await transaction.supportReport.findMany({
          where: { userId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            kind: true,
            status: true,
            page: true,
            browser: true,
            botId: true,
            runId: true,
            createdAt: true,
            updatedAt: true,
            closedAt: true,
            messages: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: {
                author: true,
                text: true,
                createdAt: true,
                pictures: { orderBy: { position: 'asc' }, select: { key: true } }
              }
            }
          }
        })
        // Sharing (task 22.5): who the user's bots are shared with, the bots shared with them, and what they made on those; no invitation, which holds an address of someone who may have no account
        const guestsOfBots = await transaction.botGuest.findMany({
          where: ofBots,
          select: {
            botId: true,
            access: true,
            createdAt: true,
            restsSince: true,
            user: { select: { name: true, email: true } }
          },
          orderBy: [{ botId: 'asc' }, { createdAt: 'asc' }, { userId: 'asc' }]
        })
        const sharedWithUser = await transaction.botGuest.findMany({
          where: { userId, bot: { deletedAt: null } },
          select: {
            botId: true,
            access: true,
            createdAt: true,
            restsSince: true,
            bot: { select: { name: true } }
          },
          orderBy: [{ createdAt: 'asc' }, { botId: 'asc' }]
        })
        const onOthers = { bot: { userId: { not: userId } } }
        const versionsOnOthers = await transaction.botVersion.groupBy({
          by: ['botId'],
          where: { authorUserId: userId, version: { gt: 0 }, ...onOthers },
          _count: { _all: true }
        })
        const runsOnOthers = await transaction.run.groupBy({
          by: ['botId'],
          where: { startedBy: userId, ...onOthers },
          _count: { _all: true }
        })
        const handovers = await transaction.botHandover.findMany({
          where: { OR: [{ fromUserId: userId }, { toUserId: userId }] },
          select: { botId: true, at: true, keeps: true, fromUserId: true },
          orderBy: [{ at: 'asc' }, { id: 'asc' }]
        })
        // The user as a reader of others' bots (task 27.6): the record is found by the id of their joined chat, and holds the bots they get and what was sent to them
        const readerRow =
          user.telegramChat === null
            ? null
            : await transaction.telegramReader.findUnique({
                where: { telegramId: user.telegramChat.chatId },
                include: {
                  bots: {
                    select: { botId: true, addedAt: true, bot: { select: { name: true, deletedAt: true } } },
                    orderBy: [{ addedAt: 'asc' }, { botId: 'asc' }]
                  }
                }
              })
        const readerPosts =
          readerRow === null
            ? []
            : await transaction.readerDelivery.findMany({
                where: { telegramId: readerRow.telegramId },
                select: { runId: true, botId: true, state: true, deliveredAt: true, deletedAt: true },
                orderBy: [{ createdAt: 'asc' }, { runId: 'asc' }]
              })
        const madeOnOthers = [...new Set([...versionsOnOthers, ...runsOnOthers].map(({ botId }) => botId))].sort()
        const { limitOverride } = user

        return {
          format: DATA_EXPORT_FORMAT,
          exportedAt: iso(at),
          ...(user.userTelegramBots.length > 0 && {
            telegramBots: user.userTelegramBots.map(({ createdAt, ...bot }) => ({ ...bot, createdAt: iso(createdAt) }))
          }),
          ...(user.telegramChat && {
            telegramChat: {
              chatId: String(user.telegramChat.chatId),
              name: user.telegramChat.name,
              joinedAt: iso(user.telegramChat.joinedAt)
            }
          }),
          ...(readerRow !== null && {
            reader: {
              telegramId: String(readerRow.telegramId),
              nickname: readerRow.nickname,
              name: readerRow.name,
              language: readerRow.language,
              phoneLanguage: readerRow.phoneLanguage,
              state: readerRow.state,
              stateAt: iso(readerRow.stateAt),
              wantsBack: readerRow.wantsBack,
              joinedAt: iso(readerRow.joinedAt),
              // The name of a bot that was deleted is no longer the reader's to read
              bots: readerRow.bots.map(({ botId, addedAt, bot }) => ({
                botId,
                botName: bot.deletedAt === null ? bot.name : null,
                addedAt: iso(addedAt)
              })),
              posts: readerPosts.map(({ deliveredAt, deletedAt, ...post }) => ({
                ...post,
                deliveredAt: isoOrNull(deliveredAt),
                deletedAt: isoOrNull(deletedAt)
              }))
            }
          }),
          ...(user.testResidence && {
            testResidence: {
              outside: user.testResidence.outside,
              answeredAt: iso(user.testResidence.answeredAt)
            }
          }),
          ...(user.testWait && { testWait: { askedAt: iso(user.testWait.askedAt) } }),
          ...(reports.length > 0 && { supportReports: this.exportedReports(reports, pictureKeys) }),
          ...(user.botIdeas.length > 0 && {
            botIdeas: user.botIdeas.map(({ createdAt, sentence }) => ({ askedAt: iso(createdAt), sentence }))
          }),
          ...(user.topicJudgements.length > 0 && {
            topicJudgements: user.topicJudgements.map(({ createdAt, refused, kind, topic, reportedAt }) => ({
              judgedAt: iso(createdAt),
              refused,
              kind,
              topic,
              reportedAt: reportedAt === null ? null : iso(reportedAt)
            }))
          }),
          ...(user.legalAcceptances.length > 0 && { legalAcceptances: acceptedLegalOf(user.legalAcceptances) }),
          ...(user.testClosure && { testModeClosedAt: iso(user.testClosure.closedAt) }),
          ...(user.serviceKeyUser && { serviceKeysSince: iso(user.serviceKeyUser.enabledAt) }),
          // What the admins noted of the person: it is data about them, though they never read it in the cabinet
          ...(user.userTags.length > 0 && {
            userTags: user.userTags
              .map(({ createdAt, tag }) => ({ title: tag.title, colour: tag.colour, putAt: iso(createdAt) }))
              .sort((a, b) => a.title.localeCompare(b.title))
          }),
          // What the bots library keeps (task 25.9): the profiles, the likes, the copies and the right to publish; no picture, no name of another's bot
          ...(bots.some(({ profile }) => profile !== null) && {
            botProfiles: bots.flatMap(({ id, profile, channelPresses }) =>
              profile === null ? [] : [exportedProfile(id, profile, channelPresses)]
            )
          }),
          ...(user.botLikes.length > 0 && {
            botLikes: user.botLikes.map(({ botId, createdAt }) => ({ botId, likedAt: iso(createdAt) }))
          }),
          ...(user.botCopies.length > 0 && {
            botCopies: user.botCopies.map(({ copyBotId, sourceBotId, createdAt }) => ({
              botId: copyBotId,
              sourceBotId,
              copiedAt: iso(createdAt)
            }))
          }),
          ...(!user.mayPublish && { publishRightTaken: { reason: user.publishDeniedReason } }),
          ...(guestsOfBots.length > 0 && {
            botGuests: guestsOfBots.map((guest) => ({
              botId: guest.botId,
              label: labelOf(guest.user),
              access: guest.access,
              since: iso(guest.createdAt),
              resting: guest.restsSince !== null
            }))
          }),
          ...(sharedWithUser.length > 0 && {
            sharedWithUser: sharedWithUser.map((guest) => ({
              botId: guest.botId,
              botName: guest.bot.name,
              access: guest.access,
              since: iso(guest.createdAt),
              resting: guest.restsSince !== null
            }))
          }),
          ...(madeOnOthers.length > 0 && {
            madeOnOthersBots: madeOnOthers.map((botId) => ({
              botId,
              versionsSaved: versionsOnOthers.find((each) => each.botId === botId)?._count._all ?? 0,
              runsStarted: runsOnOthers.find((each) => each.botId === botId)?._count._all ?? 0
            }))
          }),
          ...(handovers.length > 0 && {
            botHandovers: handovers.map(({ botId, at, keeps, fromUserId }) => ({
              botId,
              at: iso(at),
              role: fromUserId === userId ? ('former_owner' as const) : ('new_owner' as const),
              formerOwnerStayedAs: keeps === 'manager' || keeps === 'editor' || keeps === 'viewer' ? keeps : 'none'
            }))
          }),
          ...(user.setupMarks.length > 0 && {
            setupSteps: user.setupMarks.map(({ step, at }) => ({ step, reachedAt: iso(at) }))
          }),
          ...(user.setupReminders.length > 0 && {
            setupReminders: user.setupReminders.map(({ kind, at }) => ({ kind, sentAt: iso(at) }))
          }),
          profile: {
            id: user.id,
            email: user.email,
            name: user.name,
            hasAvatar: user.avatarKey !== null,
            language: user.language,
            timeZone: user.timeZone,
            onboardingDone: user.onboardingDone,
            tourDone: user.tourDone,
            plan: user.plan,
            access: user.access,
            createdAt: iso(user.createdAt),
            limitOverrides:
              limitOverride === null
                ? null
                : {
                    bots: raised(limitOverride, 'bots'),
                    topicsPerBot: raised(limitOverride, 'topicsPerBot'),
                    runsPer24Hours: raised(limitOverride, 'runsPer24Hours'),
                    fixedItemsPerBot: raised(limitOverride, 'fixedItemsPerBot'),
                    retentionDays: raised(limitOverride, 'retentionDays'),
                    dataRequestTestsPerDay: raised(limitOverride, 'dataRequestTestsPerDay'),
                    sentenceLength: raised(limitOverride, 'sentenceLength'),
                    guestsPerBot: raised(limitOverride, 'guestsPerBot')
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
            state: bot.state,
            pauseReason: bot.pauseReason,
            version: bot.version,
            createdAt: iso(bot.createdAt),
            updatedAt: iso(bot.updatedAt),
            deletedAt: isoOrNull(bot.deletedAt),
            versions: bot.versions.map(({ version, createdAt, configuration, author, sources, changes }) => ({
              version,
              createdAt: iso(createdAt),
              configuration: configuration,
              author,
              sources: storedSourcesOf(sources),
              changes
            })),
            ...(bot.draft && {
              draft: {
                baseVersion: bot.draft.baseVersion,
                revision: bot.draft.revision,
                createdAt: iso(bot.draft.createdAt),
                updatedAt: iso(bot.draft.updatedAt),
                configuration: bot.draft.configuration
              }
            }),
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
            apiKeys: bot.apiKeys.map(({ createdAt, updatedAt, ...key }) => ({
              ...key,
              createdAt: iso(createdAt),
              updatedAt: iso(updatedAt)
            })),
            runs: bot.runs.map((run) => ({
              id: run.id,
              botVersion: run.botVersion,
              trigger: run.trigger,
              byAdmin: run.byAdmin,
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
                ({
                  publishedAt,
                  position,
                  topicId,
                  partId,
                  query,
                  title,
                  link,
                  source,
                  summary,
                  foundBy,
                  ...judged
                }) => ({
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
                  fate: judged.fate,
                  keptTopicId: judged.keptTopicId,
                  keptPartId: judged.keptPartId,
                  importance: judged.importance,
                  excludedGroup: judged.excludedGroup
                })
              )
            })),
            items: items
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
          notifications: notifications.map(({ kind, params, at: createdAt, readAt }) => ({
            kind,
            params: ownParams(kind, params as Record<string, string | number>),
            createdAt: iso(createdAt),
            readAt: isoOrNull(readAt)
          })),
          library: library.map(({ kind, address, name, visibility, tags, createdAt }) => ({
            kind,
            address,
            name,
            visibility,
            tags: tags,
            createdAt: iso(createdAt)
          }))
        }
      },
      { isolationLevel: 'RepeatableRead', ...LONG_TRANSACTION }
    )
  }

  /** The reports as the export gives them; each picture waits for its bytes, and its key is noted in `pictureKeys`. */
  private exportedReports(
    reports: readonly ReportRow[],
    pictureKeys: string[]
  ): NonNullable<DataExport['supportReports']> {
    return reports.map(({ kind, status, createdAt, updatedAt, closedAt, messages, ...report }) => ({
      ...report,
      kind: reportKindSchema.parse(kind),
      status: reportStatusSchema.parse(status),
      createdAt: iso(createdAt),
      updatedAt: iso(updatedAt),
      closedAt: isoOrNull(closedAt),
      messages: messages.map((message) => ({
        author: reportAuthorSchema.parse(message.author),
        text: message.text,
        createdAt: iso(message.createdAt),
        pictures: message.pictures.map(({ key }) => {
          pictureKeys.push(key)
          return { contentType: AVATAR_CONTENT_TYPE, data: null as string | null }
        })
      }))
    }))
  }

  /** The pictures in base64, a few at a time; one that is gone, or that the storage does not give, is none: it never fails the export. */
  private async picturesOf(keys: readonly string[]): Promise<(string | null)[]> {
    const found: (string | null)[] = []
    for (let from = 0; from < keys.length; from += PICTURES_AT_ONCE) {
      found.push(
        ...(await Promise.all(
          keys.slice(from, from + PICTURES_AT_ONCE).map(async (key) => {
            const bytes = await this.files.get(key).catch(() => null)
            return bytes === null || bytes.length === 0 ? null : Buffer.from(bytes).toString('base64')
          })
        ))
      )
    }
    return found
  }
}

/** A report as the export reads it, with its messages and the keys of their pictures. */
interface ReportRow {
  readonly id: string
  readonly kind: string
  readonly status: string
  readonly page: string
  readonly browser: string
  readonly botId: string | null
  readonly runId: string | null
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly closedAt: Date | null
  readonly messages: readonly {
    readonly author: string
    readonly text: string
    readonly createdAt: Date
    readonly pictures: readonly { readonly key: string }[]
  }[]
}
