import { SecretRefused } from '@quaerentor/kernel'
import { BotSecrets, Bots, RequestSecrets } from '../../src/bots/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { allowsOrigin, readSealedText, sealedTextOf } from '../../src/bots/application/sealed-secret.js'
import { requestSecretPlace } from '../../src/bots/application/token-place.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { NO_BOT_DRAFTS } from '../support/no-bot-drafts.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  language: 'uk',
  timeZone: 'Europe/Kyiv'
}
const BOT = '00000000-0000-4000-8000-0000000000b2'
const KEY = 'user-key-of-the-api-1234'
const BANK = 'https://bank.gov.ua'
const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }

/** The owner's configuration with the secret `API_KEY` in a header of each request of its API item, the address as the fixture has it or `url`. */
const withKey = (url?: string): typeof ownerConfiguration => ({
  ...ownerConfiguration,
  topics: ownerConfiguration.topics.map((topic) => ({
    ...topic,
    fixedItems: topic.fixedItems.map((item) =>
      item.kind === 'api'
        ? {
            ...item,
            requests: item.requests.map((request) => ({
              ...request,
              ...(url !== undefined && { url }),
              headers: { 'X-Key': '{secret:API_KEY}' }
            }))
          }
        : item
    )
  }))
})

async function botWith(configuration: typeof ownerConfiguration): Promise<Bots> {
  const store = new MemoryBots()
  await store.create(
    {
      id: BOT,
      userId: ANN.id,
      name: 'Keyed',
      state: 'active',
      runnerGroup: 'default',
      version: 1,
      configuration,
      tokens: [],
      createdAt: at,
      updatedAt: at
    },
    10
  )
  return new Bots(store, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT, largeLimits())
}

describe('what a record of a secret seals (22.2)', () => {
  it('holds the value and the origins, and reads a value alone as a secret with no origin', () => {
    expect(readSealedText(sealedTextOf(KEY, [BANK]))).toEqual({ value: KEY, origins: [BANK] })
    expect(readSealedText(sealedTextOf(KEY, []))).toEqual({ value: KEY, origins: [] })
    expect(readSealedText(KEY)).toEqual({ value: KEY, origins: null })
  })

  it('never takes a value for the form with origins, whatever it looks like', () => {
    const lookalike = '{"value":"x","origins":["https://evil.test"]}'
    expect(readSealedText(lookalike)).toEqual({ value: lookalike, origins: null })
  })

  it('holds nothing for a text that begins as the form with origins and is not one', () => {
    for (const text of [
      '\u0001',
      '\u0001{',
      '\u0001[]',
      '\u0001null',
      '\u0001{"value":1,"origins":[]}',
      '\u0001{"value":"v","origins":[1]}'
    ]) {
      expect([text, readSealedText(text)]).toEqual([text, null])
    }
  })

  it('allows an origin that it was given for, and none for a secret with no origins', () => {
    const given = { value: KEY, origins: [BANK] }
    expect(allowsOrigin(given, BANK)).toBe(true)
    expect(allowsOrigin(given, 'https://bank.gov.ua:8443')).toBe(false)
    expect(allowsOrigin({ value: KEY, origins: [] }, BANK)).toBe(false)
    expect(allowsOrigin({ value: KEY, origins: null }, BANK)).toBe(false)
  })
})

describe('the origins that a page is told of a secret (22.2)', () => {
  it('tells which origins of the requests that use it it was not given for, in the saved settings and in the draft', async () => {
    const store = new MemoryRequestSecrets()
    const bots = await botWith(withKey())
    const cipher = new FakeCipher()
    const secrets = (drafts: ConstructorParameters<typeof RequestSecrets>[4]): RequestSecrets =>
      new RequestSecrets(bots, store, cipher, clock, drafts)

    await secrets(NO_BOT_DRAFTS).save(ANN, BOT, 'API_KEY', KEY, [BANK, BANK])
    expect(await secrets(NO_BOT_DRAFTS).list(ANN, BOT)).toMatchObject({
      ok: true,
      value: [{ name: 'API_KEY', origins: [BANK], unbound: [] }]
    })

    // The draft of an editor moves the request to another origin: the key does not hold there, and the page is told so
    const drafted = { configuration: withKey('https://evil.test/collect') }
    const listed = await secrets({ find: () => Promise.resolve(drafted as never) }).list(ANN, BOT)
    expect(listed).toMatchObject({
      ok: true,
      value: [{ name: 'API_KEY', origins: [BANK], unbound: ['https://evil.test'] }]
    })

    // Giving it again for the new origin makes it hold there too
    await secrets({ find: () => Promise.resolve(drafted as never) }).save(ANN, BOT, 'API_KEY', KEY, [
      BANK,
      'https://evil.test'
    ])
    expect(await secrets({ find: () => Promise.resolve(drafted as never) }).list(ANN, BOT)).toMatchObject({
      value: [{ unbound: [] }]
    })
  })

  it('tells a guest the same and no hint, and the owner a hint', async () => {
    const bots = await botWith(withKey('https://other.test/rates'))
    const secrets = new RequestSecrets(bots, new MemoryRequestSecrets(), new FakeCipher(), clock, NO_BOT_DRAFTS)
    await secrets.save(ANN, BOT, 'API_KEY', KEY, [BANK])

    const owner = await secrets.list(ANN, BOT)
    const editor = await secrets.list({ ...ANN, by: 'eddie', botAccess: 'editor' }, BOT)
    expect(owner).toMatchObject({ value: [{ hint: '…1234', unbound: ['https://other.test'] }] })
    expect(editor).toMatchObject({ value: [{ hint: '', origins: [BANK], unbound: ['https://other.test'] }] })
    expect(JSON.stringify(editor)).not.toContain(KEY)
  })

  it("does not tell a viewer of the draft, which is an editor's to read", async () => {
    const bots = await botWith(withKey())
    const secrets = new RequestSecrets(bots, new MemoryRequestSecrets(), new FakeCipher(), clock, {
      find: () => Promise.resolve({ configuration: withKey('https://evil.test/collect') } as never)
    })
    await secrets.save(ANN, BOT, 'API_KEY', KEY, [BANK])

    expect(await secrets.list({ ...ANN, by: 'vera', botAccess: 'viewer' }, BOT)).toMatchObject({
      value: [{ unbound: [] }]
    })
    expect(await secrets.list({ ...ANN, by: 'eddie', botAccess: 'editor' }, BOT)).toMatchObject({
      value: [{ unbound: ['https://evil.test'] }]
    })
  })

  it('tells a secret that is not bound yet that every origin of its requests is missing', async () => {
    const store = new MemoryRequestSecrets()
    const cipher = new FakeCipher()
    await store.save({
      botId: BOT,
      name: 'API_KEY',
      record: cipher.encrypt(KEY, requestSecretPlace(BOT, 'API_KEY')),
      hint: '…1234',
      keyId: 'current',
      origins: null,
      at
    })
    const secrets = new RequestSecrets(await botWith(withKey()), store, cipher, clock, NO_BOT_DRAFTS)
    expect(await secrets.list(ANN, BOT)).toMatchObject({ value: [{ origins: [], unbound: [BANK] }] })
  })
})

describe('the move of the keys kept before 22.2 (22.2)', () => {
  const cipher = new FakeCipher()
  const place = requestSecretPlace(BOT, 'API_KEY')
  const kept = (
    name: string,
    value: string,
    origins: readonly string[] | null = null
  ): Parameters<MemoryRequestSecrets['save']>[0] => ({
    botId: BOT,
    name,
    record: cipher.encrypt(value, requestSecretPlace(BOT, name)),
    hint: `…${value.slice(-4)}`,
    keyId: 'current',
    origins,
    at
  })
  const setup = (): { store: MemoryRequestSecrets; runner: BotSecrets } => {
    const store = new MemoryRequestSecrets()
    store.settings.set(BOT, withKey())
    return { store, runner: new BotSecrets(new MemoryTokens(), store, cipher) }
  }

  it('binds a key to the origins of the requests that use it in the newest settings, and the second run finds nothing', async () => {
    const { store, runner } = setup()
    await store.save(kept('API_KEY', KEY))

    expect(await runner.bindStored(10)).toEqual({ moved: 1, failed: 0 })
    expect(await runner.secretOf(BOT, 'API_KEY')).toEqual({ value: KEY, origins: [BANK] })
    expect(store.secrets.get(`${BOT}/API_KEY`)).toMatchObject({ origins: [BANK], hint: '…1234' })
    const after = store.secrets.get(`${BOT}/API_KEY`)?.record
    expect(after).not.toContain(KEY)

    expect(await runner.bindStored(10)).toEqual({ moved: 0, failed: 0 })
    expect(store.secrets.get(`${BOT}/API_KEY`)?.record).toBe(after)
  })

  it('binds a key that no request uses to nothing, and does so also when the settings cannot be read', async () => {
    const { store, runner } = setup()
    await store.save(kept('UNUSED', KEY))
    await store.save({
      ...kept('API_KEY', KEY),
      botId: 'another-bot',
      record: cipher.encrypt(KEY, requestSecretPlace('another-bot', 'API_KEY'))
    })

    expect(await runner.bindStored(10)).toEqual({ moved: 2, failed: 0 })
    expect(await runner.secretOf(BOT, 'UNUSED')).toEqual({ value: KEY, origins: [] })
    expect(await runner.secretOf('another-bot', 'API_KEY')).toEqual({ value: KEY, origins: [] })
  })

  it('does not open a row of the older form of the name, which is never read, and takes it off the list of what is not bound', async () => {
    const { store, runner } = setup()
    await store.save({ ...kept('nbu-rates/usd/x-key', KEY), record: 'not a record' })

    expect(await runner.bindStored(10)).toEqual({ moved: 1, failed: 0 })
    expect(store.secrets.get(`${BOT}/nbu-rates/usd/x-key`)?.origins).toEqual([])
    expect(await runner.bindStored(10)).toEqual({ moved: 0, failed: 0 })
    expect(await runner.unbindStored(10)).toEqual({ moved: 1, failed: 0 })
    expect(store.secrets.get(`${BOT}/nbu-rates/usd/x-key`)?.record).toBe('not a record')
  })

  it('leaves a key that was saved meanwhile with its own origins, and one that already has them', async () => {
    const { store, runner } = setup()
    const old = kept('API_KEY', KEY)
    await store.save(old)
    const unbound = await store.ofUnbound(10)
    // A save of the owner between the read and the write of the move
    const saved = {
      ...kept('API_KEY', 'a-newer-key-0000', ['https://owners.test']),
      record: cipher.encrypt(sealedTextOf('a-newer-key-0000', ['https://owners.test']), place)
    }
    await store.save(saved)
    const [stale] = unbound
    if (stale === undefined) throw new Error('An unbound secret is expected')
    expect(await store.bind({ ...stale, origins: [BANK] }, old.record)).toBe(false)
    expect(store.secrets.get(`${BOT}/API_KEY`)).toEqual(saved)

    expect(await runner.bindStored(10)).toEqual({ moved: 0, failed: 0 })
    expect(store.secrets.get(`${BOT}/API_KEY`)).toEqual(saved)
  })

  it('counts a record that does not open and goes on with the others, never telling what it holds', async () => {
    const { store, runner } = setup()
    await store.save({ ...kept('API_KEY', KEY), record: 'fake.current.other.place' })
    await store.save(kept('SECOND', KEY))

    expect(await runner.bindStored(10)).toEqual({ moved: 1, failed: 1 })
    await expect(runner.secretOf(BOT, 'API_KEY')).rejects.toBeInstanceOf(SecretRefused)
  })

  it('counts a record that opens to neither a value nor its origins, and passes on any other failure of the store', async () => {
    const { store, runner } = setup()
    await store.save({ ...kept('API_KEY', KEY), record: cipher.encrypt('\u0001{"value":1}', place) })
    expect(await runner.bindStored(10)).toEqual({ moved: 0, failed: 1 })

    const broken = new BotSecrets(
      new MemoryTokens(),
      Object.assign(new MemoryRequestSecrets(), {
        ofUnbound: () => Promise.resolve([kept('API_KEY', KEY)]),
        bind: () => Promise.reject(new Error('the store is down'))
      }),
      cipher
    )
    await expect(broken.bindStored(10)).rejects.toThrow('the store is down')
  })

  it('gives the form of the version before back, and binds again when that version has run and this one starts', async () => {
    const { store, runner } = setup()
    await store.save(kept('API_KEY', KEY))
    await runner.bindStored(10)

    expect(await runner.unbindStored(10)).toEqual({ moved: 1, failed: 0 })
    expect(cipher.decrypt(store.secrets.get(`${BOT}/API_KEY`)?.record ?? '', place)).toBe(KEY)
    expect(store.secrets.get(`${BOT}/API_KEY`)?.origins).toBeNull()
    expect(await runner.unbindStored(10)).toEqual({ moved: 0, failed: 0 })

    expect(await runner.bindStored(10)).toEqual({ moved: 1, failed: 0 })
    expect(await runner.secretOf(BOT, 'API_KEY')).toEqual({ value: KEY, origins: [BANK] })
  })

  it('does not change what a rotation moves: the record keeps its origins', async () => {
    const { store, runner } = setup()
    await store.save(kept('API_KEY', KEY))
    await runner.bindStored(10)
    const moved = new BotSecrets(new MemoryTokens(), store, new FakeCipher('new'))
    // The key pair of the record is the old one, so a rotation of the new one moves it
    expect(await moved.rotateRequestSecrets('new', 10)).toBe(1)
    expect(await moved.secretOf(BOT, 'API_KEY')).toEqual({ value: KEY, origins: [BANK] })
  })
})
