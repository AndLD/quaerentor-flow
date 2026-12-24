import {
  API_KEY_PROVIDER,
  type BotConfiguration,
  type SetupStep,
  SOURCE_KIND,
  type TestMode as TestModeAnswer,
  type TestRefusalAnswer,
  TEST_RESIDENCE,
  type TrySettings
} from '@quaerentor/contracts'
import { type Clock, failed, limitedAddress, type Result, succeeded } from '@quaerentor/kernel'
import type { BotDrafts, BotOwner, Bots } from '../../bots/index.js'
import { RUN_FAILURE, type Runs, type StoredRun, type TestRefusal } from '../../runs/index.js'
import type { ServiceKeySwitch } from '../../accounts/index.js'
import type { ServiceKeyRoom } from '../../service-keys/index.js'
import { inRefusedRegion } from '../domain/europe.js'
import { settingsHashOf } from './judged-settings.js'
import type { TestModeRepository } from './test-mode-repository.js'
import { refusalOf, type TopicJudgements } from './topic-judgements.js'

/** Why the test mode gives no run, beside the refusals of a start. */
export const TEST_FAILURE = {
  /** The user has not said where they live. */
  ResidenceNeeded: 'residence-needed',
  /** The European Economic Area, Switzerland or the United Kingdom, by a time zone or the user's own word. */
  Region: 'region',
  /** No key of the service has room. */
  NoKeyRoom: 'no-key-room',
  /** An admin closed the test mode for the user. */
  Closed: 'closed',
  /** A topic of the bot is not served. */
  TopicRefused: 'topic-refused',
  /** The bot's settings are not judged yet and the user's judgements of the day are used up. */
  JudgementsUsed: 'judgements-used'
} as const
export type TestFailure = (typeof TEST_FAILURE)[keyof typeof TEST_FAILURE]

/** Why a test run did not start, and when the limit that refused it opens again. */
export type TestStartRefusal = TestRefusal | { readonly failure: TestFailure; readonly opensAt?: undefined }

/** The keyed hash of a network address, by which its runs of a day are counted. */
export type HashAddress = (address: string) => string

/** Whether a run of these settings asks Tavily: one of the bot's enabled sources is Tavily. */
const searchesTavily = ({ sources }: BotConfiguration): boolean =>
  sources.sources.some((source) => source.enabled && source.kind === SOURCE_KIND.Tavily)

/** The token of `TestMode` among the providers. */
export const TEST_MODE = Symbol('TestMode')

/**
 * The test mode (record 0013): who may run a test, and the start of one. The limits are the runs' own, counted under their locks; a service's
 * key with room is asked first, so that no search is paid for a run that cannot write.
 */
export class TestMode {
  constructor(
    private readonly repository: TestModeRepository,
    private readonly runs: Pick<Runs, 'test' | 'testUsage' | 'testLimits'>,
    private readonly keys: Pick<ServiceKeyRoom, 'hasRoom'>,
    private readonly bots: Pick<Bots, 'read'>,
    private readonly drafts: Pick<BotDrafts, 'settingsOfRun'>,
    private readonly judgements: Pick<TopicJudgements, 'find' | 'countSince' | 'report'>,
    private readonly hashAddress: HashAddress,
    private readonly clock: Clock,
    private readonly serviceKeys: Pick<ServiceKeySwitch, 'isOn'>
  ) {}

  async status(user: BotOwner): Promise<TestModeAnswer> {
    const [outside, usage, ready, webReady, waiting, closed, onServiceKeys] = await Promise.all([
      this.repository.residenceOf(user.id),
      this.runs.testUsage(user.id),
      this.keys.hasRoom(API_KEY_PROVIDER.Gemini),
      this.keys.hasRoom(API_KEY_PROVIDER.Tavily),
      this.repository.isWaiting(user.id),
      this.repository.isClosed(user.id),
      this.serviceKeys.isOn(user.id)
    ])
    const { perUser, perUserADay } = await this.runs.testLimits()
    const left = Math.max(perUser - usage.used, 0)
    return {
      // The country is no bar for a user an admin put on the service's keys: nothing is asked of them, and nothing of what they said is changed
      residence: onServiceKeys
        ? TEST_RESIDENCE.Outside
        : outside === null
          ? TEST_RESIDENCE.Unanswered
          : outside
            ? TEST_RESIDENCE.Outside
            : TEST_RESIDENCE.Inside,
      regionRefused: !onServiceKeys && inRefusedRegion(user.timeZone),
      ready,
      wider: webReady && usage.widerLeft > 0,
      left,
      leftToday: Math.min(left, Math.max(perUserADay - usage.today, 0)),
      ...(usage.userOpensAt && { opensAt: usage.userOpensAt.toISOString() }),
      ...(usage.serviceOpensAt && { serviceOpensAt: usage.serviceOpensAt.toISOString() }),
      waiting,
      closed,
      serviceKeys: onServiceKeys
    }
  }

  /** What is known of the bot's topics as they are now: a refusal, or nothing. */
  async refusalOfBot(user: BotOwner, botId: string): Promise<Result<TestRefusalAnswer, typeof RUN_FAILURE.NotFound>> {
    const bot = await this.bots.read(user, botId)
    if (!bot.ok) return failed(RUN_FAILURE.NotFound)
    return succeeded(await this.refusalFor(user.id, bot.value.configuration))
  }

  /** Keeps that the user says the refusal of the bot's topics is wrong, for the admins to see. */
  async report(user: BotOwner, botId: string): Promise<Result<TestRefusalAnswer, typeof RUN_FAILURE.NotFound>> {
    const bot = await this.bots.read(user, botId)
    if (!bot.ok) return failed(RUN_FAILURE.NotFound)
    await this.judgements.report(user.id, settingsHashOf(bot.value.configuration), this.clock.now())
    return succeeded(await this.refusalFor(user.id, bot.value.configuration))
  }

  /** Keeps that the user reached a step of the first setup. */
  markSetup(userId: string, step: SetupStep): Promise<void> {
    return this.repository.markSetup(userId, step, this.clock.now())
  }

  /** Asks to be told by email when a test is possible. */
  waitFor(userId: string): Promise<void> {
    return this.repository.wait(userId, this.clock.now())
  }

  answer(userId: string, outside: boolean): Promise<void> {
    return this.repository.saveResidence(userId, outside, this.clock.now())
  }

  /**
   * `timeZone` is the browser's; either it or the account's being of a refused country refuses, and so does the user's word. `address` is the
   * request's network address, counted as the sign-up counts it (an IPv6 one by its /64 network, I-167), of which only a keyed hash is kept, for a day.
   */
  async start(
    user: BotOwner,
    botId: string,
    timeZone: string,
    address: string | undefined,
    wider = false,
    settings?: TrySettings
  ): Promise<Result<StoredRun, TestStartRefusal>> {
    const barred = await this.refusalOfServiceKey(user, timeZone)
    if (barred !== null) return failed({ failure: barred })
    // The settings the run will take: the draft's where the bot has one, unless the live ones are asked for (task 21.15)
    const bot = await this.drafts.settingsOfRun(user, botId, settings)
    if (!bot.ok) return failed({ failure: RUN_FAILURE.NotFound })
    const { configuration } = bot.value.bot
    const refused = await this.topicStop(user.id, configuration)
    if (refused !== null) return failed({ failure: refused })
    // A bot with Tavily among its own sources asks the service's key too, so its run is a wider one (I-141). With no key of Tavily with
    // room, the run searches the news alone and takes none of the wider runs
    const searchesWeb = wider || searchesTavily(configuration)
    const web = searchesWeb && (await this.keys.hasRoom(API_KEY_PROVIDER.Tavily))
    return this.runs.test(
      user,
      botId,
      address === undefined ? undefined : this.hashAddress(limitedAddress(address)),
      web || undefined,
      settings
    )
  }

  /**
   * Why a key of the service is not spent for the user now, or nothing when it may be: a test run, and a bot set up from a sentence (21.9).
   * `timeZone` is the browser's.
   */
  async refusalOfServiceKey(user: Pick<BotOwner, 'id' | 'timeZone'>, timeZone: string): Promise<TestFailure | null> {
    if (await this.repository.isClosed(user.id)) return TEST_FAILURE.Closed
    // The countries are a hint to the admin and no bar once they put the user on the service's keys; off, the rule holds again (task 13.21)
    if (!(await this.serviceKeys.isOn(user.id))) {
      const outside = await this.repository.residenceOf(user.id)
      if (outside === null) return TEST_FAILURE.ResidenceNeeded
      if (!outside || inRefusedRegion(timeZone) || inRefusedRegion(user.timeZone)) return TEST_FAILURE.Region
    }
    return (await this.keys.hasRoom(API_KEY_PROVIDER.Gemini)) ? null : TEST_FAILURE.NoKeyRoom
  }

  /** Why the topics stop a run before it starts: known to be refused, or not judged and with no judgement of the day left. */
  private async topicStop(userId: string, configuration: BotConfiguration): Promise<TestFailure | null> {
    const judged = await this.judgements.find(userId, settingsHashOf(configuration), this.clock.now())
    if (judged !== null) return judged.refused === true ? TEST_FAILURE.TopicRefused : null
    const made = await this.judgements.countSince(userId, this.clock.now())
    const { judgementsPerUserADay } = await this.runs.testLimits()
    return made < judgementsPerUserADay ? null : TEST_FAILURE.JudgementsUsed
  }

  private async refusalFor(userId: string, configuration: BotConfiguration): Promise<TestRefusalAnswer> {
    const judged = await this.judgements.find(userId, settingsHashOf(configuration), this.clock.now())
    const refusal = refusalOf(judged)
    return refusal === undefined ? {} : { refusal }
  }
}
