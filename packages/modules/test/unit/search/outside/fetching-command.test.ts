import { SecretRefused } from '@quaerentor/kernel'
import { type FetchingAdmin, fetchingServersCommand } from '../../../../src/search/application/fetching-command.js'
import { MAIN_ALONE, type FetchingSnapshot } from '../../../../src/search/domain/fetching-servers.js'
import { fetcherSecretPlace } from '../../../../src/search/domain/fetching-servers.js'
import { FakeCipher } from '../../../support/fake-cipher.js'

describe('the command that fills the list of the fetching servers', () => {
  let snapshot: FetchingSnapshot
  const calls: string[] = []
  const admin: FetchingAdmin = {
    read: () => Promise.resolve(snapshot),
    add: (server) => {
      calls.push(`add ${server.name} ${server.address} ${server.publicAddress}`)
      snapshot = {
        ...snapshot,
        servers: [...snapshot.servers, { ...server, paused: false, checked: true, certificateFingerprint: null }]
      }
      return Promise.resolve(snapshot.version + 1)
    },
    replaceRules: (rules, version) => {
      calls.push(`rules ${JSON.stringify(rules)} at ${String(version)}`)
      snapshot = { ...snapshot, rules }
      return Promise.resolve(2)
    },
    pause: (name, paused) => {
      calls.push(`${paused ? 'pause' : 'resume'} ${name}`)
      return Promise.resolve(3)
    },
    replaceSecret: (name, sealed) => {
      calls.push(`secret ${name} ${sealed}`)
      return Promise.resolve(4)
    },
    remove: (name) => {
      calls.push(`remove ${name}`)
      return name === 'second'
        ? Promise.resolve(5)
        : Promise.reject(new Error(`there is no fetching server named ${name}`))
    }
  }
  const cipher = new FakeCipher()
  const run = async (...args: string[]): Promise<{ code: number; lines: string[] }> => {
    const lines: string[] = []
    const code = await fetchingServersCommand(args, { admin, encrypter: cipher, secret: () => 'the-secret' }, (line) =>
      lines.push(line)
    )
    return { code, lines }
  }

  beforeEach(() => {
    snapshot = { ...MAIN_ALONE, version: 7 }
    calls.length = 0
  })

  it('lists the main server alone, then the servers with what each reads', async () => {
    expect((await run('list')).lines).toEqual(['Version 7', 'main (built in): everything'])

    await run('add', 'second', 'http://fetcher:3003', 'main')
    await run('reads', 'second', 'only', 'google-news')
    await run('reads', 'main', 'except', 'google-news')

    expect((await run('list')).lines).toEqual([
      'Version 7',
      'main (built in): everything except google-news',
      'second at http://fetcher:3003, out by main: only google-news'
    ])
  })

  it('adds a server with a secret that is sealed for its place and shown once, and that reads nothing yet', async () => {
    const { code, lines } = await run('add', 'second', 'http://fetcher:3003', 'main')

    expect(code).toBe(0)
    expect(lines.join('\n')).toContain('Its secret, shown once: the-secret')
    expect(calls).toEqual(['add second http://fetcher:3003 main'])
    const [server] = snapshot.servers
    expect(cipher.decrypt(server?.sealedSecret ?? '', fetcherSecretPlace('second'))).toBe('the-secret')
    expect(() => cipher.decrypt(server?.sealedSecret ?? '', fetcherSecretPlace('third'))).toThrow(SecretRefused)
    expect(snapshot.rules).toEqual({})
  })

  it('sets what a server reads at the version it read, pauses, resumes and gives a new secret', async () => {
    expect((await run('reads', 'second', 'except', 'google-news', 'feeds')).code).toBe(0)
    expect(calls).toEqual(['rules {"second":{"kind":"except","sources":["google-news","feeds"]}} at 7'])
    expect((await run('reads', 'second', 'all')).lines).toEqual(['second reads everything.'])
    expect((await run('pause', 'second')).lines).toEqual(['second is paused.'])
    expect((await run('resume', 'second')).lines).toEqual(['second is taking requests again.'])
    expect((await run('secret', 'second')).lines).toEqual(['The new secret of second, shown once: the-secret'])
  })

  it('says why a change was refused and exits with 1, and the usage with 2 for what it does not understand', async () => {
    expect(await run('remove', 'ghost')).toEqual({ code: 1, lines: ['there is no fetching server named ghost'] })
    for (const args of [
      [],
      ['frobnicate'],
      ['reads', 'second'],
      ['reads', 'second', 'only'],
      ['reads', 'second', 'only', 'bing'],
      ['add', 'second'],
      ['list', 'x']
    ]) {
      const { code, lines } = await run(...args)
      expect(code).toBe(2)
      expect(lines[0]).toMatch(/^Usage/)
    }
  })

  it('makes a long secret of its own when it is not given one, shows a server with no rule as reading nothing, and takes a server away', async () => {
    const lines: string[] = []
    await fetchingServersCommand(
      ['add', 'second', 'http://fetcher:3003', 'main'],
      { admin, encrypter: cipher },
      (line) => lines.push(line)
    )
    const secret = /shown once: (\S+)/.exec(lines.join('\n'))?.[1] ?? ''

    expect(secret.length).toBeGreaterThanOrEqual(32)
    expect((await run('list')).lines.at(-1)).toBe('second at http://fetcher:3003, out by main: nothing yet')
    expect((await run('remove', 'second')).lines).toEqual(['second is taken away.'])
  })
})
