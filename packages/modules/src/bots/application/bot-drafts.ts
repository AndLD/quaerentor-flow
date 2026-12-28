import {
  type BotConfiguration,
  draftOverLive,
  type PublishDraft,
  TRY_SETTINGS,
  type TrySettings,
  type SaveDraft
} from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { BotDraftRepository } from './bot-draft-repository.js'
import type { BotRepository } from './bot-repository.js'
import type { BotOwner, Bots } from './bots.js'
import { BOT_FAILURE, type BotFailure, type LimitBreach, type StoredBot, type StoredDraft } from './stored-bot.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The token of `BotDrafts` among the providers. */
export const BOT_DRAFTS = Symbol('BotDrafts')

/** A bot's draft with the live bot and the settings the draft was made over. */
export interface DraftState {
  readonly live: StoredBot
  /** The draft as it would be published, or none. */
  readonly draft: StoredDraft | null
  readonly base: BotConfiguration | null
}

/** A bot with the settings that a test takes, and whether they are the draft's. */
export interface SettingsOfRun {
  readonly bot: StoredBot
  readonly draft: boolean
}

/**
 * The draft of a bot's settings (task 21.15): one for a bot, beside the live settings, which only a test takes. Publishing it is a save by the
 * checks every save passes; a scheduled run and "run now" read the live settings alone, so nothing here moves them until then.
 */
export class BotDrafts {
  constructor(
    private readonly repository: BotRepository,
    private readonly drafts: BotDraftRepository,
    private readonly bots: Bots,
    private readonly clock: Clock
  ) {}

  /** The draft of a user's bot, with what it was made over. */
  async read(owner: Pick<BotOwner, 'id'>, botId: string): Promise<Result<DraftState, typeof BOT_FAILURE.NotFound>> {
    const live = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (live === null) return failed(BOT_FAILURE.NotFound)
    const stored = await this.drafts.find(owner.id, botId)
    if (stored === null) return succeeded({ live, draft: null, base: null })
    // The versions that the service made by itself (the sources its runs found) leave the draft as it was: it is not behind (I-202)
    if (
      stored.baseVersion !== live.version &&
      (await this.repository.settingsUnchangedSince(botId, stored.baseVersion))
    ) {
      return succeeded({
        live,
        draft: withLiveChannels(live, { ...stored, baseVersion: live.version }),
        base: live.configuration
      })
    }
    const base =
      stored.baseVersion === live.version
        ? live.configuration
        : await this.repository.configurationOf(botId, stored.baseVersion)
    return succeeded({ live, draft: withLiveChannels(live, stored), base })
  }

  /**
   * Saves the draft: the first save over the live version that the page read, a later one over the revision it read. What a save
   * checks is the schema; the plan's limits are checked when the draft is published.
   */
  async save(owner: Pick<BotOwner, 'id'>, botId: string, request: SaveDraft): Promise<Result<DraftState, BotFailure>> {
    const live = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (live === null) return failed(BOT_FAILURE.NotFound)
    const at = this.clock.now()
    const configuration = draftOverLive(live.configuration, request.configuration)
    const saved =
      request.revision === undefined
        ? await this.drafts.create(owner.id, botId, { version: request.version ?? live.version, configuration, at })
        : await this.drafts.replace(owner.id, botId, { revision: request.revision, configuration, at })
    if (typeof saved === 'string') return failed(saved)
    return this.read(owner, botId)
  }

  /**
   * Saves settings as the draft that the bot has now, or as its first one over the live version: for a change made without the draft's
   * revision in hand, such as a source added to it by its own route. Refused as a save is, where the draft moved on meanwhile.
   */
  async saveCurrent(
    owner: Pick<BotOwner, 'id'>,
    botId: string,
    configuration: BotConfiguration
  ): Promise<Result<DraftState, BotFailure>> {
    const state = await this.read(owner, botId)
    if (!state.ok) return state
    const { live, draft } = state.value
    return this.save(
      owner,
      botId,
      draft === null ? { version: live.version, configuration } : { revision: draft.revision, configuration }
    )
  }

  /**
   * Makes the draft the next version of the bot: by the checks of a save, the plan's limits too, and over the channels the bot has now. A bot
   * whose live settings were saved since the draft was made is not written over unless `overwrite` says so, after the user has seen both.
   */
  async publish(
    owner: Pick<BotOwner, 'id' | 'by' | 'botAccess'>,
    botId: string,
    { revision, overwrite }: PublishDraft
  ): Promise<Result<StoredBot, BotFailure | LimitBreach>> {
    const state = await this.read(owner, botId)
    if (!state.ok) return state
    const { live, draft } = state.value
    if (draft === null) return failed(BOT_FAILURE.NoDraft)
    if (draft.revision !== revision) return failed(BOT_FAILURE.DraftStale)
    if (draft.baseVersion !== live.version && overwrite !== true) return failed(BOT_FAILURE.DraftBehind)
    return this.bots.update(
      owner,
      botId,
      { version: live.version, configuration: draft.configuration },
      { draftRevision: revision }
    )
  }

  /** Discards the draft: the live settings stay as they are. */
  async discard(owner: Pick<BotOwner, 'id'>, botId: string): Promise<Result<true, typeof BOT_FAILURE.NotFound>> {
    const found = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    if (found === null) return failed(BOT_FAILURE.NotFound)
    await this.drafts.discard(owner.id, botId)
    return succeeded(true)
  }

  /**
   * A bot with the settings a test takes: the draft's, over the bot's channels, where the bot has one and `choice` is not the live
   * settings, and the live settings otherwise.
   */
  async settingsOfRun(
    owner: Pick<BotOwner, 'id'>,
    botId: string,
    choice: TrySettings = TRY_SETTINGS.Draft
  ): Promise<Result<SettingsOfRun, typeof BOT_FAILURE.NotFound>> {
    const state = await this.read(owner, botId)
    if (!state.ok) return state
    const { live, draft } = state.value
    return succeeded(
      draft !== null && choice === TRY_SETTINGS.Draft
        ? { bot: { ...live, configuration: draft.configuration }, draft: true }
        : { bot: live, draft: false }
    )
  }
}

/** A draft as it would be published: its settings over the channels the bot has now. */
const withLiveChannels = (live: StoredBot, draft: StoredDraft): StoredDraft => ({
  ...draft,
  configuration: draftOverLive(live.configuration, draft.configuration)
})
