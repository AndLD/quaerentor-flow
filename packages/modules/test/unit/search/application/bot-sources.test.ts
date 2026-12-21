import { RunKeys, SERVICE_KEY_HELD } from '../../../../src/service-keys/index.js'
import { keysAre } from '../../../support/key-check.js'
import type { BotConfiguration } from '@quaerentor/contracts'
import { type Logger, RUN_TRIGGER } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../../../src/accounts/index.js'
import { BotSources } from '../../../../src/search/application/bot-sources.js'
import type { ItemSearcher } from '../../../../src/search/application/item-searcher.js'
import { SearchFailed } from '../../../../src/search/index.js'
import { FakeCipher } from '../../../support/fake-cipher.js'
import { MemoryKeys } from '../../../support/memory-keys.js'
import { NO_OUTLETS } from '../../../support/search/no-outlets.js'
import { ownerConfiguration } from '../../../support/owner-configuration.js'
import { RecordingNotifier } from '../../../support/notifications/memory-notifications.js'
import { runKeysOf } from '../../../support/run-keys.js'

const USER = '00000000-0000-4000-8000-00000000000a'
const BOT = { userId: USER, botId: '00000000-0000-4000-8000-0000000000b1', trigger: RUN_TRIGGER.Manual }
const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const keysOf: string[] = []
const searchers = {
  searcherOf: (_settings: unknown, key: string | null): ItemSearcher => {
    keysOf.push(String(key))
    return { search: () => Promise.resolve([]) }
  }
}
const withoutTavily: BotConfiguration['sources'] = {
  ...ownerConfiguration.sources,
  sources: ownerConfiguration.sources.sources.filter((source) => source.kind !== 'tavily')
}

describe("a bot's sources for a run", () => {
  beforeEach(() => {
    keysOf.length = 0
  })

  it("takes the user's key of Tavily only when an enabled source needs it, and refuses a run without it", async () => {
    const store = new MemoryKeys()
    const sources = new BotSources(
      runKeysOf(new UserKeys(store, new FakeCipher(), new RecordingNotifier())),
      searchers,
      NO_OUTLETS,
      log
    )
    await expect(sources.forRun(BOT, ownerConfiguration.sources, 1)).rejects.toThrow(
      new SearchFailed("the bot's user has no key of Tavily")
    )
    expect((await sources.forRun(BOT, withoutTavily, 1)).key).toBeNull()
    await new ApiKeys(store, new FakeCipher(), keysAre(), { now: () => new Date(0) }, new RecordingNotifier()).save(
      USER,
      'tavily',
      'tvly-key'
    )
    expect((await sources.forRun(BOT, ownerConfiguration.sources, 1)).key).toBe('tvly-key')
    expect(
      await (
        await sources.searchOf(BOT, ownerConfiguration.sources, 1)
      ).search('q', { from: new Date(0), to: new Date(1) })
    ).toEqual([])
  })

  it("takes the service's key for a test run, and goes without Tavily when the service has none with room", async () => {
    let room = true
    const sources = new BotSources(
      new RunKeys(
        { open: () => Promise.reject(new Error("a test run never opens a user's key")) },
        { hasRoom: () => Promise.resolve(room) },
        () => () => Promise.resolve(new Response('{}'))
      ),
      searchers,
      NO_OUTLETS,
      log
    )
    const test = { ...BOT, trigger: RUN_TRIGGER.Test, web: true }

    // A run that was not counted as a wider one asks Tavily nothing, a source of the bot's own included (I-141)
    expect((await sources.forRun({ ...test, web: false }, ownerConfiguration.sources, 1)).key).toBeNull()
    expect((await sources.forRun(test, ownerConfiguration.sources, 1)).key).toBe(SERVICE_KEY_HELD)
    room = false
    const without = await sources.forRun(test, ownerConfiguration.sources, 1)

    expect(without.key).toBeNull()
    await expect(without.sources.search('q', { from: new Date(0), to: new Date(1) })).rejects.toThrow(
      'no source of the search is enabled'
    )
  })

  it("searches the web too in a wider test run, on the service's key, and in no run of another kind", async () => {
    const sources = new BotSources(
      new RunKeys(
        { open: () => Promise.resolve(null) },
        { hasRoom: () => Promise.resolve(true) },
        () => () => Promise.resolve(new Response('{}'))
      ),
      searchers,
      NO_OUTLETS,
      log
    )
    const test = { ...BOT, trigger: RUN_TRIGGER.Test, web: true, wider: 'uk' as const }

    // The bot has no source of Tavily: the run adds one, with the service's key
    expect((await sources.forRun(test, withoutTavily, 1)).key).toBe(SERVICE_KEY_HELD)
    expect(keysOf).toHaveLength(withoutTavily.sources.filter((source) => source.enabled).length + 1)
    // A bot that searches Tavily itself gets no second one
    keysOf.length = 0
    await sources.forRun(test, ownerConfiguration.sources, 1)
    expect(keysOf).toHaveLength(ownerConfiguration.sources.sources.filter((source) => source.enabled).length)
    // A scheduled run never takes the service's key, whatever it is told
    expect((await sources.forRun({ ...BOT, wider: 'uk' }, withoutTavily, 1)).key).toBeNull()
  })
})
