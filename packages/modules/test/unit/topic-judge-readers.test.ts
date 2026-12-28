import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { RUN_TRIGGER, SKIP_REASON } from '@quaerentor/kernel'
import { TopicJudge } from '../../src/test-mode/application/topic-judge.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const configuration = {
  ...ownerConfiguration,
  destinations: [{ ...main, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL, mode: 'live' as const }]
}
const run = { userId: 'owner', botId: 'bot', trigger: RUN_TRIGGER.Scheduled } as const

/** A judge for whom the owner has no chat of their own, and the service's bot answers: only the chat is missing. */
function judgeWith(readers: string[]): TopicJudge {
  return new TopicJudge(
    { claim: () => Promise.resolve(null), decide: () => Promise.resolve() },
    { open: () => Promise.resolve(null) },
    { modelOf: () => ({ generateStructured: () => Promise.reject(new Error('not asked')) }) },
    () => Promise.resolve(10),
    { now: () => new Date(0) },
    { isClosed: () => Promise.resolve(false) },
    { unavailable: (_userId, chatNeeded = true) => Promise.resolve(chatNeeded) },
    { audienceOf: () => Promise.resolve({ readers }) }
  )
}

describe('the digest that waits for a chat, when the bot has readers (task 27.2)', () => {
  it('stops a run of a digest alone while its owner has no chat and the bot no reader', async () => {
    expect(await judgeWith([]).judge(run, configuration)).toBe(SKIP_REASON.DigestUnavailable)
  })

  it('lets it start while readers can get the post, whatever the owner’s own chat', async () => {
    expect(await judgeWith(['5001']).judge(run, configuration)).toBeNull()
  })
})
