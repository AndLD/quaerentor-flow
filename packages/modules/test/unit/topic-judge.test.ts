import { botConfigurationSchema, type BotConfiguration, DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { TopicJudge } from '../../src/test-mode/application/topic-judge.js'
import {
  refusalOf,
  type TopicJudgement,
  type TopicJudgements,
  type TopicVerdict
} from '../../src/test-mode/application/topic-judgements.js'
import { judgedSettingsOf, settingsHashOf } from '../../src/test-mode/application/judged-settings.js'
import { LanguageModelContentBlocked } from '../../src/writing/application/language-model-content-blocked.js'
import { LanguageModelUnavailable } from '../../src/writing/application/language-model-unavailable.js'
import type { LanguageModel, StructuredRequest } from '../../src/writing/application/language-model.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const at = new Date('2026-12-21T10:00:00Z')
const configuration = botConfigurationSchema.parse(ownerConfiguration)
const test = { userId: 'ann', trigger: 'test' } as const

const changed = (over: Partial<BotConfiguration>): BotConfiguration => ({ ...configuration, ...over })

describe('what of a bot’s settings is judged', () => {
  it('is every word that steers a run and its posts, so that a change of one asks for a new judgement', () => {
    const hash = settingsHashOf(configuration)
    const renamed = configuration.topics.map((topic) => ({ ...topic, name: 'another' }))

    expect(settingsHashOf(changed({ description: 'another' }))).not.toBe(hash)
    expect(settingsHashOf(changed({ topics: renamed }))).not.toBe(hash)
    expect(settingsHashOf(changed({ exclude: [] }))).not.toBe(hash)
    expect(judgedSettingsOf(configuration)).toContain('templates')
  })

  it('leaves out when it runs, how much it keeps, where it publishes and the order of its keys', () => {
    const hash = settingsHashOf(configuration)
    const reordered = Object.fromEntries(Object.entries(configuration).reverse()) as BotConfiguration

    expect(settingsHashOf(reordered)).toBe(hash)
    expect(
      settingsHashOf(
        changed({
          schedule: { times: ['03:00'] },
          itemLimit: 7,
          lookBackHours: 48,
          timeZone: 'Asia/Tokyo',
          destinations: configuration.destinations.map((destination) => ({ ...destination, channel: '@elsewhere' }))
        })
      )
    ).toBe(hash)
  })
})

interface Given {
  known?: Partial<TopicJudgement> | 'none left'
  reply?: unknown
  key?: boolean
  closed?: boolean
  digestUnavailable?: boolean
}

interface SetUp {
  judge: TopicJudge
  asked: StructuredRequest<unknown>[]
  decided: TopicVerdict[]
  claimed: number[]
}

const setUp = ({
  known = {},
  reply = { kind: 'none', topic: '' },
  key = true,
  closed = false,
  digestUnavailable = false
}: Given = {}): SetUp => {
  const asked: StructuredRequest<unknown>[] = []
  const decided: TopicVerdict[] = []
  const claimed: number[] = []
  const judgements: Pick<TopicJudgements, 'claim' | 'decide'> = {
    claim: (_userId, _hash, _at, limit) => {
      claimed.push(limit)
      return Promise.resolve(
        known === 'none left' ? null : { refused: null, kind: null, topic: null, reported: false, ...known }
      )
    },
    decide: (_userId, _hash, verdict) => Promise.resolve(void decided.push(verdict))
  }
  const model: LanguageModel = {
    generateStructured: <Answer>(request: StructuredRequest<Answer>): Promise<Answer> => {
      asked.push(request)
      return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply as Answer)
    }
  }
  const judge = new TopicJudge(
    judgements,
    { open: () => Promise.resolve(key ? { key: 'held' } : null) },
    { modelOf: () => model },
    () => Promise.resolve(10),
    { now: () => at },
    { isClosed: () => Promise.resolve(closed) },
    { unavailable: () => Promise.resolve(digestUnavailable) }
  )
  return { judge, asked, decided, claimed }
}

describe('the refusal that a judgement shows', () => {
  it('is none where nothing is judged or refused, and names no topic where none was kept', () => {
    const judged = { refused: true, kind: 'fraud', topic: null, reported: false } as const

    expect(refusalOf(null)).toBeUndefined()
    expect(refusalOf({ refused: false, kind: null, topic: null, reported: false })).toBeUndefined()
    expect(refusalOf({ ...judged, kind: null })).toBeUndefined()
    expect(refusalOf(judged)).toEqual({ kind: 'fraud', topic: '', reported: false })
  })
})

const [channel] = configuration.destinations
const digestOf = (id: string): BotConfiguration['destinations'][number] => ({
  ...(channel as NonNullable<typeof channel>),
  id,
  network: NETWORK.Digest,
  channel: DIGEST_CHANNEL
})
const digestAlone = changed({ destinations: [digestOf('digest')] })

describe('the digest of a bot', () => {
  it('starts no run that has no other destination while it cannot go out, and no other run', async () => {
    const { judge } = setUp({ digestUnavailable: true })
    const scheduled = { userId: 'ann', trigger: 'scheduled' } as const

    expect(await judge.judge(scheduled, digestAlone)).toBe('digest')
    expect(
      await judge.judge(scheduled, changed({ destinations: [...configuration.destinations, digestOf('d')] }))
    ).toBeNull()
    expect(await judge.judge(scheduled, configuration)).toBeNull()
    expect(await judge.judge({ userId: 'ann', trigger: 'preview' }, digestAlone)).toBeNull()
    expect(await setUp().judge.judge(scheduled, digestAlone)).toBeNull()
  })

  it('is judged once on the user’s own key, without taking one of the service’s judgements of the day', async () => {
    const { judge, asked, decided, claimed } = setUp({ reply: { kind: 'sexual', topic: 'x' } })
    const run = { userId: 'ann', trigger: 'scheduled' } as const

    expect(await judge.digestAllowed(run, digestAlone)).toBe(false)
    expect([asked.length, decided, claimed[0]]).toEqual([
      1,
      [expect.objectContaining({ refused: true })],
      Number.MAX_SAFE_INTEGER
    ])
  })

  it('takes a judgement made already, allows what no topic refuses, and fails where the user has no key', async () => {
    const run = { userId: 'ann', trigger: 'scheduled' } as const
    const known = setUp({ known: { refused: true, kind: 'sexual' } })
    expect(await known.judge.digestAllowed(run, digestAlone)).toBe(false)
    expect(known.asked).toEqual([])
    expect(await setUp().judge.digestAllowed(run, digestAlone)).toBe(true)
    await expect(setUp({ key: false }).judge.digestAllowed(run, digestAlone)).rejects.toThrow('no key')
  })
})

describe('the judgement of a test run’s topics', () => {
  it('never judges a run of the user’s own keys', async () => {
    const { judge, claimed } = setUp()

    expect(await judge.judge({ userId: 'ann', trigger: 'manual' }, configuration)).toBeNull()
    expect(claimed).toEqual([])
  })

  it('stops a run of a user the test mode was closed for since, before any judgement', async () => {
    const { judge, claimed, asked } = setUp({ closed: true })

    expect(await judge.judge(test, configuration)).toBe('closed')
    expect([...claimed, ...asked]).toEqual([])
  })

  it('asks the model once for the settings and keeps what it says', async () => {
    const allowed = setUp()
    const refused = setUp({ reply: { kind: 'sales', topic: 'x'.repeat(300) } })

    expect(await allowed.judge.judge(test, configuration)).toBeNull()
    expect(await refused.judge.judge(test, configuration)).toBe('topic')

    expect(allowed.claimed).toEqual([10])
    expect(allowed.asked[0]?.input).toBe(judgedSettingsOf(configuration))
    expect(allowed.decided).toEqual([{ refused: false }])
    expect(refused.decided).toEqual([{ refused: true, kind: 'sales', topic: 'x'.repeat(200) }])
  })

  it('takes a judgement made already, and stops where the day’s judgements are used up', async () => {
    const allowed = setUp({ known: { refused: false } })
    const refused = setUp({ known: { refused: true, kind: 'fraud' } })
    const none = setUp({ known: 'none left' })

    expect(await allowed.judge.judge(test, configuration)).toBeNull()
    expect(await refused.judge.judge(test, configuration)).toBe('topic')
    expect(await none.judge.judge(test, configuration)).toBe('judgements')
    expect([...allowed.asked, ...refused.asked, ...none.asked]).toEqual([])
  })

  it('takes what the provider refuses by its own rules as refused, and not as a failure', async () => {
    const provider = setUp({ reply: new LanguageModelContentBlocked('blocked') })

    expect(await provider.judge.judge(test, configuration)).toBe('topic')
    expect(provider.decided).toEqual([{ refused: true, kind: 'provider', topic: '' }])
    await provider.judge.refusedByProvider(test, configuration)
    expect(provider.decided).toHaveLength(2)
  })

  it('leaves the settings unjudged when the model fails or the service has no key', async () => {
    const down = setUp({ reply: new LanguageModelUnavailable('overloaded') })
    const keyless = setUp({ key: false })

    await expect(down.judge.judge(test, configuration)).rejects.toThrow(LanguageModelUnavailable)
    await expect(keyless.judge.judge(test, configuration)).rejects.toThrow(ServiceKeysExhausted)
    expect([...down.decided, ...keyless.decided]).toEqual([])
  })
})
