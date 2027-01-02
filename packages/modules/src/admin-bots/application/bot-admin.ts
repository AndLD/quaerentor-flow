import {
  ADMIN_BOTS_PAGE_SIZE,
  type AdminBot,
  type AdminBotConfiguration,
  type AdminBotDetail,
  type AdminBotList,
  type AdminBotSearch,
  type BotConfiguration
} from '@quaerentor/contracts'
import { failed, type Result } from '@quaerentor/kernel'
import { type BotOwner, type Bots } from '../../bots/index.js'
import type { RunReport, RunReports } from '../../publishing/index.js'
import { RUN_FAILURE, type RunRefusal, type Runs, type StoredRun } from '../../runs/index.js'
import type { AdminBotRecord, BotAdminStore } from './bot-admin-store.js'
import { CLEARING_REFUSAL, type ClearingResult, type RunClearing } from './run-clearing.js'

/** The token of `BotAdmin` among the providers. */
export const BOT_ADMIN = Symbol('BotAdmin')

/** What of a bot's owner the actions need: who they are; the rest is for the bots a user creates. */
export const actingAs = (ownerId: string): BotOwner => ({ id: ownerId, language: 'en', timeZone: 'UTC' })
const ownerOf = ({ ownerId }: AdminBotRecord): BotOwner => actingAs(ownerId)

const botOf = (record: AdminBotRecord): AdminBot => ({
  id: record.id,
  name: record.name,
  state: record.state,
  ...(record.pauseReason && { pauseReason: record.pauseReason }),
  version: record.version,
  runnerGroup: record.runnerGroup,
  owner: { id: record.ownerId, email: record.ownerEmail },
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString()
})

/**
 * What the admin's page of a bot shows of its configuration, named one field at a time (I-216): nothing is left out of a copy, so a field that
 * joins the configuration later is not sent until it is added here, and no address of a source, query, note or request of the user reaches an admin.
 */
const shownOf = (configuration: BotConfiguration): AdminBotConfiguration => ({
  topics: configuration.topics.map(({ name, itemLimit }) => ({ name, ...(itemLimit !== undefined && { itemLimit }) })),
  tags: [...configuration.tags],
  channels: configuration.destinations.map(({ channel }) => channel),
  itemLimit: configuration.itemLimit,
  schedule: { times: [...configuration.schedule.times] },
  timeZone: configuration.timeZone,
  reviewBeforePublishing: configuration.reviewBeforePublishing,
  reviewRules: { ...configuration.reviewRules },
  fixedItems: configuration.topics.reduce((sum, topic) => sum + topic.fixedItems.length, 0)
})

/**
 * What the admin area does with the bots of every user (task 13.4): the list with its search, a bot's page, and the actions of the bot's owner
 * done in their name through the same services, so that a pause, a resume or a run of an admin is the owner's own: the schedules follow, and
 * a run counts against the owner's runs of the 24 hours. Each route that calls it is guarded by its permission.
 */
export class BotAdmin {
  constructor(
    private readonly store: BotAdminStore,
    private readonly bots: Bots,
    private readonly runs: Runs,
    private readonly reports: RunReports,
    private readonly clearing: RunClearing
  ) {}

  /** A page of the bots, the newest first, with the cursor of the next page when there is one. */
  async search({ search = '', after }: AdminBotSearch): Promise<AdminBotList> {
    const found = await this.store.page(
      search,
      after === undefined ? null : { createdAt: new Date(after.createdAt), id: after.id },
      ADMIN_BOTS_PAGE_SIZE + 1
    )
    const page = found.slice(0, ADMIN_BOTS_PAGE_SIZE)
    const last = page.at(-1)
    return {
      bots: page.map(botOf),
      next: found.length > page.length && last ? { createdAt: last.createdAt.toISOString(), id: last.id } : null
    }
  }

  /** A bot with what its newest configuration shows on the admin's page; nothing when there is no such bot. */
  async detail(botId: string): Promise<AdminBotDetail | null> {
    const record = await this.store.find(botId)
    const configuration = record && (await this.bots.configurationOf(record.id, record.version))
    return record && configuration ? { bot: botOf(record), configuration: shownOf(configuration) } : null
  }

  pause(botId: string): Promise<AdminBot | null> {
    return this.change(botId, (owner) => this.bots.pause(owner, botId))
  }

  resume(botId: string): Promise<AdminBot | null> {
    return this.change(botId, (owner) => this.bots.resume(owner, botId, true))
  }

  /** Runs the bot now, refused as its owner's "run now" is. */
  async run(botId: string): Promise<Result<StoredRun, RunRefusal>> {
    const record = await this.store.find(botId)
    return record === null ? failed({ failure: RUN_FAILURE.NotFound }) : this.runs.runNowByAdmin(ownerOf(record), botId)
  }

  /** A bot's newest runs; nothing when there is no such bot. */
  async runsOf(botId: string): Promise<StoredRun[] | null> {
    const record = await this.store.find(botId)
    if (record === null) return null
    const listed = await this.runs.list(ownerOf(record), botId)
    return listed.ok ? listed.value : null
  }

  /** A run with its breakdown and its posts; nothing when the bot or the run is not there. */
  async report(botId: string, runId: string): Promise<RunReport | null> {
    const record = await this.store.find(botId)
    return record === null ? null : this.reports.of(ownerOf(record), botId, runId, false)
  }

  /** Shows what clearing a run takes, or, asked again by the same admin within 10 minutes, begins to clear it. */
  async clear(adminId: string, botId: string, runId: string, confirm: boolean): Promise<ClearingResult> {
    const record = await this.store.find(botId)
    return record === null
      ? { refused: CLEARING_REFUSAL.NotFound }
      : this.clearing.clear(adminId, ownerOf(record), botId, runId, confirm)
  }

  private async change(
    botId: string,
    act: (owner: BotOwner) => Promise<Result<unknown, unknown>>
  ): Promise<AdminBot | null> {
    const record = await this.store.find(botId)
    if (record === null || !(await act(ownerOf(record))).ok) return null
    const changed = await this.store.find(botId)
    return changed && botOf(changed)
  }
}
