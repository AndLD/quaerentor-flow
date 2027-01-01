import { type BotConfiguration, readStoredConfiguration, type StoredConfigurationReading } from '@quaerentor/contracts'
import { type Logger, type Notifier, NOTIFICATION_KIND } from '@quaerentor/kernel'

/** The settings of one bot that this version of the service cannot read (I-179): a reader of one bot throws it, and the API answers `bot_unreadable`. */
export class UnreadableBotError extends Error {
  constructor(
    readonly botId: string,
    readonly problems: readonly string[]
  ) {
    super(`The stored settings of the bot ${botId} cannot be read: ${problems.join('; ')}`)
    this.name = 'UnreadableBotError'
  }
}

/** What reading the stored settings of the bots finds, which no reader hides: a field left out, or settings that cannot be read. */
export interface SettingsReadings {
  /** A field of a stored row that this version does not know was left out of the reading. */
  ignored(botId: string, fields: readonly string[]): void
  /** The settings of a bot cannot be read: it is left out of the readers of many bots. */
  unreadable(botId: string, problems: readonly string[]): Promise<void>
}

/** For a store that is read in a test with no one to tell. */
export const UNWATCHED_SETTINGS: SettingsReadings = {
  ignored: () => undefined,
  unreadable: () => Promise.resolve()
}

/** The name of what the admins are told of a bot, once until it ends. */
/** How long a bot's unreadable settings are not raised again by this process. */
const RAISE_AGAIN_MS = 15 * 60_000

export const unreadableAlarmName = (botId: string): string => `bot-unreadable:${botId}`

/**
 * Logs what reading finds, once for a bot while the process runs, and tells the alarm chat once for a bot (the notifier keeps what it
 * raised, so a restart does not tell it again). No word of the settings goes to the chat, and no name of a person.
 */
export class WatchedSettings implements SettingsReadings {
  private readonly logged = new Set<string>()
  private readonly raisedAt = new Map<string, number>()

  constructor(
    private readonly log: Logger,
    private readonly notifier: Notifier
  ) {}

  ignored(botId: string, fields: readonly string[]): void {
    if (!this.first(`ignored:${botId}:${fields.join(',')}`)) return
    this.log.info(
      { botId, fields },
      'fields of the stored settings of a bot that this version does not know were left out'
    )
  }

  async unreadable(botId: string, problems: readonly string[]): Promise<void> {
    if (this.first(`unreadable:${botId}`)) {
      this.log.warn(
        { botId, problems },
        'the stored settings of a bot cannot be read: it is left out of the schedules and the retention'
      )
    }
    // Raised again after a while, which the notifier answers with nothing while the alarm goes on: an alarm that the chat has not heard, since its kind was switched off, is told once it is on (I-245)
    const now = Date.now()
    const before = this.raisedAt.get(botId)
    if (before !== undefined && now - before < RAISE_AGAIN_MS) return
    this.raisedAt.set(botId, now)
    await this.notifier.raise(unreadableAlarmName(botId), { kind: NOTIFICATION_KIND.BotUnreadable, params: { botId } })
  }

  private first(key: string): boolean {
    if (this.logged.has(key)) return false
    this.logged.add(key)
    return true
  }
}

/** Reads the stored settings of one bot and reports what the reading finds. */
async function look(readings: SettingsReadings, botId: string, stored: unknown): Promise<StoredConfigurationReading> {
  const reading = readStoredConfiguration(stored)
  if (!reading.readable) await readings.unreadable(botId, reading.problems)
  else if (reading.ignored.length > 0) readings.ignored(botId, reading.ignored)
  return reading
}

/** For a reader of many bots: nothing for settings that cannot be read, which are told and left out. */
export async function readSettingsOrSkip(
  readings: SettingsReadings,
  botId: string,
  stored: unknown
): Promise<BotConfiguration | null> {
  const reading = await look(readings, botId, stored)
  return reading.readable ? reading.configuration : null
}

/** For a reader of one bot: settings that cannot be read are told, and the reader says so by throwing. */
export async function readSettings(
  readings: SettingsReadings,
  botId: string,
  stored: unknown
): Promise<BotConfiguration> {
  const reading = await look(readings, botId, stored)
  if (!reading.readable) throw new UnreadableBotError(botId, reading.problems)
  return reading.configuration
}
