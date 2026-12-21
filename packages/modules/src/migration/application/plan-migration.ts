import {
  API_KEY_PROVIDER,
  BOT_STATE,
  PAUSE_REASON,
  type ApiKeyProvider,
  type BotConfiguration
} from '@quaerentor/contracts'
import { normalizeLink, RUN_STATE, RUN_TRIGGER, secretCleaner, STAGE, STAGE_STATE } from '@quaerentor/kernel'
import type { Stages } from '../../runs/index.js'
import { DELIVERY_STATE } from '../../publishing/index.js'
import type { LegacyData, LegacyPost, LegacyRun } from '../domain/legacy-data.js'
import { stableId } from '../domain/stable-id.js'
import { planLibrary } from './plan-library.js'
import {
  channelsOf,
  destinationIdOf,
  itemLimitNotes,
  LEGACY_TIME_ZONE,
  legacyConfiguration
} from './legacy-configuration.js'
import type {
  BotRow,
  BotSecretRow,
  UserApiKeyRow,
  BotVersionRow,
  DeliveryRow,
  MigrationRows,
  MovedMessage,
  ItemRow,
  RunRow,
  UserRow
} from './migration-rows.js'

/** The version of the configuration that the move saves, and that its runs name. */
const MOVED_VERSION = 1

/** What the move is asked: whose bot it is, what the bot is called and the moment it is made. */
export interface MigrationRequest {
  /** The user of the service whose bot this becomes: the one whose id the API's access token names. */
  readonly owner: string
  readonly botName: string
  readonly at: Date
  /**
   * The bot is a test copy beside the process of 0.1.0 (task 16.10): its ids are its own, so that the move of the real channel later makes
   * a bot beside it, and no delivery comes with it, so that nothing of the service touches a post of the real channel.
   */
  readonly copy?: boolean
}

/** The id of the owner's copy of the bot (task 16.10), of which there is one. */
export const copyBotId = (owner: string): string => stableId(owner, 'bot', 'copy')

/** The records of the secrets: what the move makes of a value of 0.1.0 before it is written. */
export interface Sealer {
  destinationToken(botId: string, destinationId: string, value: string): BotSecretRow
  apiKey(userId: string, provider: ApiKeyProvider, value: string): UserApiKeyRow
}

/** What the move would write, before it asks the store which of it is written already. */
export interface MigrationPlan {
  readonly rows: MigrationRows
  /** The records of 0.1.0 that have no home in the service yet, each with where it goes. */
  readonly left: readonly string[]
  /** What the move did not carry over exactly, and why. */
  readonly notes: readonly string[]
}

const clean = secretCleaner()

const stageRecord = (
  state: Stages[keyof Stages]['state'],
  from?: Date,
  to?: Date,
  error?: string
): Stages[keyof Stages] => ({
  state,
  attempts: state === STAGE_STATE.Waiting ? 0 : 1,
  ...(error === undefined ? {} : { error }),
  ...(from === undefined || state === STAGE_STATE.Waiting ? {} : { startedAt: from.toISOString() }),
  ...(to === undefined || state === STAGE_STATE.Waiting ? {} : { finishedAt: to.toISOString() })
})

/** A run of 0.1.0 as the run of the service it ended as, with the stages that ran. */
function runOf(
  run: LegacyRun,
  post: LegacyPost | undefined,
  context: { readonly botId: string; readonly userId: string; readonly id: string }
): RunRow {
  const ended = run.finishedAt ?? run.startedAt
  let state: string
  let stages: Stages
  if (run.outcome !== 'succeeded') {
    const error = clean(run.error ?? 'the process of 0.1.0 stopped before the run ended')
    state = RUN_STATE.Failed
    stages = {
      [STAGE.Search]: stageRecord(STAGE_STATE.Failed, run.startedAt, ended, error),
      [STAGE.Writing]: stageRecord(STAGE_STATE.Waiting),
      [STAGE.Publishing]: stageRecord(STAGE_STATE.Waiting)
    }
  } else {
    const published = post?.state === 'published' || post?.state === 'deleted'
    state = published ? RUN_STATE.Published : post?.state === 'composed' ? RUN_STATE.NotDelivered : RUN_STATE.Rejected
    stages = {
      [STAGE.Search]: stageRecord(STAGE_STATE.Done, run.startedAt, ended),
      [STAGE.Writing]: stageRecord(STAGE_STATE.Done, ended, ended),
      [STAGE.Publishing]:
        post === undefined || post.state === 'rejected'
          ? stageRecord(STAGE_STATE.Waiting)
          : stageRecord(STAGE_STATE.Done, ended, post.publishedAt ?? ended)
    }
  }
  return {
    id: context.id,
    botId: context.botId,
    userId: context.userId,
    botVersion: MOVED_VERSION,
    trigger: run.trigger === 'manual' ? RUN_TRIGGER.Manual : RUN_TRIGGER.Scheduled,
    state,
    skipReason: null,
    windowFrom: run.timeWindow.from,
    windowTo: run.timeWindow.to,
    stages,
    createdAt: run.startedAt,
    updatedAt: ended
  }
}

/** The deliveries of a post: one for each channel it reached or missed, in the destination of that channel. */
function deliveriesOf(
  post: LegacyPost,
  context: {
    readonly runId: string
    readonly botId: string
    readonly destinations: ReadonlyMap<string, string>
    readonly retentionDays: number | null
  },
  unmatched: Set<string>
): DeliveryRow[] {
  const at = post.publishedAt ?? post.composedAt
  const rows: DeliveryRow[] = []
  const entries = [
    ...post.messages.map((entry) => ({ ...entry, reason: null as string | null })),
    ...post.missed.map((entry) => ({ ...entry, reason: entry.reason }))
  ]
  for (const entry of entries) {
    const destinationId = context.destinations.get(entry.channel.address)
    if (destinationId === undefined) {
      unmatched.add(entry.channel.address)
      continue
    }
    const messages: MovedMessage[] = entry.messageIds.map((id) => ({ kind: 'text', body: '', id: Number(id) }))
    const reached = entry.reason === null
    rows.push({
      runId: context.runId,
      destinationId,
      botId: context.botId,
      chat: entry.channel.address,
      messages,
      state: !reached
        ? DELIVERY_STATE.Failed
        : post.state === 'deleted'
          ? DELIVERY_STATE.Deleted
          : DELIVERY_STATE.Delivered,
      error: entry.reason === null ? null : clean(entry.reason),
      retentionDays: context.retentionDays,
      deliveredAt: reached ? at : null,
      deletedAt: post.state === 'deleted' ? (post.deletedAt ?? at) : null,
      createdAt: post.composedAt,
      updatedAt: post.deletedAt ?? at
    })
  }
  return rows
}

/** The secrets of 0.1.0's environment that the service keeps: the token of the publisher bot per destination, and the keys per user. */
function secretsOf(
  data: LegacyData,
  owner: string,
  botId: string,
  destinationIds: readonly string[],
  seal: Sealer
): Pick<MigrationRows, 'botSecrets' | 'userApiKeys'> {
  const token = data.environment['PUBLISHER_BOT_TOKEN']
  const keys: [ApiKeyProvider, string | undefined][] = [
    [API_KEY_PROVIDER.Tavily, data.environment['TAVILY_API_KEY']],
    [API_KEY_PROVIDER.Gemini, data.environment['GEMINI_API_KEY']]
  ]
  return {
    botSecrets:
      token === undefined || token === ''
        ? []
        : destinationIds.map((destinationId) => seal.destinationToken(botId, destinationId, token)),
    userApiKeys: keys.flatMap(([provider, value]) =>
      value === undefined || value === '' ? [] : [seal.apiKey(owner, provider, value)]
    )
  }
}

/**
 * What the move of 0.1.0 writes for its owner: the account, the bot with the first version of its configuration, and the bot's runs, items
 * items, deliveries, outlets and feeds, each with an id made of the owner and the record of 0.1.0, so that a second run finds every row it wrote.
 */
export function planMigration(
  data: LegacyData,
  request: MigrationRequest,
  seal: Sealer,
  knownEntries: ReadonlyMap<string, string>
): MigrationPlan {
  const { owner, botName, at } = request
  const configuration: BotConfiguration = legacyConfiguration(data)
  const space = request.copy === true ? 'copy-' : ''
  const idOf = (kind: string, legacyId: string): string => stableId(owner, `${space}${kind}`, legacyId)
  const botId = request.copy === true ? copyBotId(owner) : stableId(owner, 'bot', 'owner')
  const paused = data.settings.schedulePaused
  const user: UserRow = { id: owner, language: configuration.language, timeZone: LEGACY_TIME_ZONE, createdAt: at }
  const bot: BotRow = {
    id: botId,
    userId: owner,
    name: botName,
    state: paused ? BOT_STATE.Paused : BOT_STATE.Active,
    pauseReason: paused ? PAUSE_REASON.User : null,
    version: MOVED_VERSION,
    createdAt: at,
    updatedAt: at
  }
  const version: BotVersionRow = { botId, version: MOVED_VERSION, configuration, createdAt: at }

  const runIds = new Map(data.runs.map((run) => [run.id, idOf('run', run.id)]))
  const postOfRun = new Map<string, LegacyPost>()
  for (const post of data.posts) {
    const known = postOfRun.get(post.runId)
    if (known === undefined || known.composedAt < post.composedAt) postOfRun.set(post.runId, post)
  }
  const runs = data.runs.map((run) =>
    runOf(run, postOfRun.get(run.id), { botId, userId: owner, id: idOf('run', run.id) })
  )

  const startedAt = new Map(data.runs.map((run) => [run.id, run.startedAt]))
  const items = data.newsItems.map((item): ItemRow => ({
    id: idOf('news-item', item.id),
    botId,
    runId: runIds.get(item.runId) ?? idOf('run', item.runId),
    title: item.title,
    link: item.link,
    normalizedLink: normalizeLink(item.link),
    source: item.source,
    summary: item.summary,
    publishedAt: item.publishedAt,
    foundBy: item.foundBy,
    topicId: item.placement.topicId,
    partId: item.placement.partId ?? null,
    importance: item.importance,
    createdAt: startedAt.get(item.runId) ?? item.publishedAt
  }))

  const destinations = new Map(channelsOf(data).map((channel, position) => [channel, destinationIdOf(position)]))
  const retentionDays = configuration.retention.enabled ? configuration.retention.days : null
  const unmatched = new Set<string>()
  const deliveries = (request.copy === true ? [] : data.runs).flatMap((run) => {
    const post = postOfRun.get(run.id)
    return post === undefined
      ? []
      : deliveriesOf(post, { runId: idOf('run', run.id), botId, destinations, retentionDays }, unmatched)
  })

  const { candidates } = data.untransferred
  const library = planLibrary(data, configuration, { owner, botId, at, known: knownEntries, runIds })
  const runIdsOfPosts = new Set(data.posts.map((post) => post.runId))
  const orphanPosts = [...runIdsOfPosts].filter((runId) => !runIds.has(runId)).length
  return {
    rows: {
      users: [user],
      bots: [bot],
      botVersions: [version],
      ...secretsOf(data, owner, botId, [...destinations.values()], seal),
      runs,
      items,
      deliveries,
      libraryEntries: library.libraryEntries,
      libraryUses: library.libraryUses
    },
    left: [
      `${String(candidates)} candidates of the runs: they are diagnostics that 0.1.0 deletes after its clean-up days, and the service keeps no such record of a moved run`,
      'the token and the chat of the admin bot: the service has no admin bot, its operations are the web pages and the admin notifications'
    ],
    notes: [
      ...itemLimitNotes(data),
      ...library.notes,
      ...(unmatched.size === 0
        ? []
        : [
            `posts reached channels that TELEGRAM_CHANNELS does not name now, so their deliveries are left out: ${[...unmatched].join(', ')}`
          ]),
      ...(orphanPosts === 0
        ? []
        : [`${String(orphanPosts)} posts name a run that the store of 0.1.0 does not hold, so they are left out`]),
      request.copy === true
        ? 'no delivery of 0.1.0 comes with the copy, so the service never takes down or sends again a post of the channels of 0.1.0'
        : 'the text of a post was never stored by 0.1.0, so a moved delivery keeps only its message ids: its take-down and its retention work, a resend of a missed channel does not',
      "the letters of the language rules file are the language pack's in the service, so only its notes are moved"
    ]
  }
}
