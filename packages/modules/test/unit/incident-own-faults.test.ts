import { API_KEY_STATE } from '@quaerentor/contracts'
import { type Logger, OWN_FAULT, ownFaultOf, RUN_TRIGGER } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../src/accounts/index.js'
import { MessageNotSent, SEND_FAILURE } from '../../src/publishing/index.js'
import { publishingFailureOf } from '../../src/publishing/application/publishing-stage.js'
import { BotSources, SearchFailed } from '../../src/search/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { keysAre } from '../support/key-check.js'
import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { MemoryKeys } from '../support/memory-keys.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

// What the user's own setup causes makes no incident (task 18.3): each kind of the one list, by the error that decides it where it is seen.

const ANN = 'ann'
const clock = { now: (): Date => new Date('2027-01-10T10:00:00Z') }
const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

async function annsKey(service = false): Promise<UserKeys> {
  const accounts = new MemoryKeys()
  const notifier = new RecordingNotifier()
  await new ApiKeys(accounts, new FakeCipher(), keysAre(), clock, notifier).save(
    ANN,
    'gemini',
    'account-key-of-ann-0000000000'
  )
  return new UserKeys(accounts, new FakeCipher(), notifier, new MemoryBotKeys(new Map()), {
    isOn: () => Promise.resolve(service)
  })
}

describe('the user’s own faults, one test for each kind (task 18.3)', () => {
  it('covers every kind of the list', () => {
    expect(Object.values(OWN_FAULT)).toEqual(['key_invalid', 'quota_used_up', 'no_key', 'channel_refused'])
  })

  it(`${OWN_FAULT.KeyInvalid}: the provider refused the user's own key in the run`, async () => {
    const opened = await (await annsKey()).open(ANN, 'gemini')
    expect(opened?.fault?.()).toBeUndefined()

    await opened?.found(API_KEY_STATE.Invalid)

    expect(opened?.fault?.()).toBe(OWN_FAULT.KeyInvalid)
  })

  it(`${OWN_FAULT.QuotaUsedUp}: the quota of the user's own key is used up`, async () => {
    const opened = await (await annsKey()).open(ANN, 'gemini')

    await opened?.found(API_KEY_STATE.QuotaUsedUp)

    expect(opened?.fault?.()).toBe(OWN_FAULT.QuotaUsedUp)
  })

  it('a key found valid again is no fault, and the service’s own keys are never the user’s', async () => {
    const opened = await (await annsKey()).open(ANN, 'gemini')
    await opened?.found(API_KEY_STATE.Invalid)
    await opened?.found(API_KEY_STATE.Valid)
    expect(opened?.fault?.()).toBeUndefined()

    const service = await (await annsKey(true)).open(ANN, 'gemini')
    await service?.found(API_KEY_STATE.Invalid)
    expect(service?.fault?.()).toBeUndefined()
  })

  it(`${OWN_FAULT.NoKey}: the bot needs a key of Tavily that its user has not saved`, async () => {
    const sources = new BotSources({ open: () => Promise.resolve(null) }, {} as never, {} as never, log)
    const bot = { userId: ANN, botId: 'news', trigger: RUN_TRIGGER.Scheduled }
    const configuration = { sources: [{ id: 'tavily', kind: 'tavily', enabled: true }] } as never

    const refused = await sources.forRun(bot, configuration, 1).catch((error: unknown) => error)

    expect(refused).toBeInstanceOf(SearchFailed)
    expect((refused as SearchFailed).fault).toBe(OWN_FAULT.NoKey)
  })

  it.each([
    ['its access lost', new MessageNotSent(SEND_FAILURE.Lasting, 'no rights', undefined, true)],
    ['its token refused', new MessageNotSent(SEND_FAILURE.Lasting, 'unauthorized', undefined, false, false, true)],
    ['put out by the receiver', new MessageNotSent(SEND_FAILURE.Lasting, 'blocked', undefined, false, true)]
  ])(`${OWN_FAULT.ChannelRefused}: the channel refused the bot, %s`, (_case, error) => {
    expect(publishingFailureOf(error)).toEqual({
      source: 'stage',
      kind: 'MessageNotSent',
      ownFault: OWN_FAULT.ChannelRefused
    })
  })

  it('names the channel’s refusal on the error itself, so that the queue and the filter report it nowhere', () => {
    expect(ownFaultOf(new MessageNotSent(SEND_FAILURE.Lasting, 'no rights', undefined, true))).toBe(
      OWN_FAULT.ChannelRefused
    )
    expect(ownFaultOf(new MessageNotSent(SEND_FAILURE.Lasting, 'other'))).toBeUndefined()
    expect(ownFaultOf(new SearchFailed('no key', undefined, OWN_FAULT.NoKey))).toBe(OWN_FAULT.NoKey)
  })

  it('a message that the network did not take for another reason is the service’s incident', () => {
    expect(publishingFailureOf(new MessageNotSent(SEND_FAILURE.Unanswered, 'no answer'))).toEqual({
      source: 'stage',
      kind: 'MessageNotSent'
    })
    expect(publishingFailureOf(new TypeError('x'))).toEqual({ source: 'stage', kind: 'TypeError' })
  })
})
