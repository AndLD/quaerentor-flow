import { jest } from '@jest/globals'
import type { Logger } from '@quaerentor/kernel'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { alarmOf } from '../../src/notifications/application/alarms.js'
import {
  readSettings,
  readSettingsOrSkip,
  UnreadableBotError,
  unreadableAlarmName,
  UNWATCHED_SETTINGS,
  WatchedSettings
} from '../../src/bots/application/settings-readings.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const BOT = '00000000-0000-4000-8000-0000000000b3'

const watched = (): {
  settings: WatchedSettings
  log: Record<keyof Logger, jest.Mock>
  notifier: RecordingNotifier
} => {
  const log = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  const notifier = new RecordingNotifier()
  return { settings: new WatchedSettings(log, notifier), log, notifier }
}

describe('what reading the stored settings of the bots finds (I-179)', () => {
  it('tells the alarm chat once for a bot, and logs it once, however often it is read', async () => {
    const { settings, log, notifier } = watched()

    await settings.unreadable(BOT, ['language: Invalid option'])
    await settings.unreadable(BOT, ['language: Invalid option'])
    await settings.unreadable('00000000-0000-4000-8000-0000000000b4', ['topics: Invalid input'])

    expect(log.warn).toHaveBeenCalledTimes(2)
    expect([...notifier.raised.keys()]).toEqual([
      unreadableAlarmName(BOT),
      unreadableAlarmName('00000000-0000-4000-8000-0000000000b4')
    ])
    expect(notifier.raised.get(unreadableAlarmName(BOT))).toEqual({
      kind: NOTIFICATION_KIND.BotUnreadable,
      params: { botId: BOT }
    })
  })

  it('logs a field that was left out once, with the names of the fields', () => {
    const { settings, log } = watched()

    settings.ignored(BOT, ['pinnedBy'])
    settings.ignored(BOT, ['pinnedBy'])

    expect(log.info).toHaveBeenCalledTimes(1)
    expect(log.info).toHaveBeenCalledWith({ botId: BOT, fields: ['pinnedBy'] }, expect.stringContaining('left out'))
  })

  it('words the alarm with the bot and nothing of its user', () => {
    const text = alarmOf({ kind: NOTIFICATION_KIND.BotUnreadable, params: { botId: BOT } })

    expect(text).toContain(BOT)
    expect(text).toMatch(/^🟡 🤖 /)
  })

  it('raises the alarm again after a quarter of an hour, so that a chat whose kind was switched off hears it once the kind is on (I-245)', async () => {
    const { settings, log } = watched()
    const now = jest.spyOn(Date, 'now')
    const raise = jest.spyOn(RecordingNotifier.prototype, 'raise')
    now.mockReturnValue(1_000_000)
    await settings.unreadable(BOT, ['a'])
    now.mockReturnValue(1_000_000 + 5 * 60_000)
    await settings.unreadable(BOT, ['a'])
    expect(raise).toHaveBeenCalledTimes(1)

    now.mockReturnValue(1_000_000 + 16 * 60_000)
    await settings.unreadable(BOT, ['a'])

    expect(raise).toHaveBeenCalledTimes(2)
    expect(log.warn).toHaveBeenCalledTimes(1)
    now.mockRestore()
    raise.mockRestore()
  })

  it('reads for a store with no one to tell, and still gives nothing or the error for settings that cannot be read', async () => {
    const stored = { ...ownerConfiguration, language: 'klingon' }

    expect(await readSettingsOrSkip(UNWATCHED_SETTINGS, BOT, stored)).toBeNull()
    await expect(readSettings(UNWATCHED_SETTINGS, BOT, stored)).rejects.toBeInstanceOf(UnreadableBotError)
    expect(await readSettings(UNWATCHED_SETTINGS, BOT, { ...ownerConfiguration, extra: 1 })).toEqual(ownerConfiguration)
  })

  it('gives a reader of many nothing, and a reader of one the error, for settings that cannot be read', async () => {
    const { settings, notifier } = watched()
    const stored = { ...ownerConfiguration, language: 'klingon' }

    expect(await readSettingsOrSkip(settings, BOT, stored)).toBeNull()
    await expect(readSettings(settings, BOT, stored)).rejects.toBeInstanceOf(UnreadableBotError)
    expect(await readSettings(settings, BOT, ownerConfiguration)).toEqual(ownerConfiguration)
    expect(notifier.raised.size).toBe(1)
  })
})
