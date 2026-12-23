import { SecretRefused } from '@quaerentor/kernel'
import {
  type KeyCount,
  reasonOf,
  rotationCommand,
  ROTATION_USAGE,
  SecretRotation,
  type RotationStore
} from '../../src/secret-rotation/index.js'
import { FakeCipher } from '../support/fake-cipher.js'

const SILENT = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const CIPHER = new FakeCipher('new')

/** Stores that hold counts by key id, and census over them. */
function stores(
  held: Record<string, Record<string, number>>,
  writes = 0
): { rotation: SecretRotation; steps: RotationStore[] } {
  const steps: RotationStore[] = Object.keys(held).map((name) => ({
    name,
    rotate: (keyId, batch) => {
      const counts = held[name] ?? {}
      const old = Object.keys(counts).find((id) => id !== keyId && (counts[id] ?? 0) > 0)
      if (old === undefined) return Promise.resolve(0)
      const moved = Math.min(batch, counts[old] ?? 0)
      counts[old] = (counts[old] ?? 0) - moved + writes
      counts[keyId] = (counts[keyId] ?? 0) + moved
      return Promise.resolve(moved)
    }
  }))
  const census = {
    count: (): Promise<KeyCount[]> =>
      Promise.resolve(
        Object.entries(held).flatMap(([store, counts]) =>
          Object.entries(counts)
            .filter(([, records]) => records > 0)
            .map(([keyId, records]) => ({ store, keyId, records }))
        )
      )
  }
  return { steps, rotation: new SecretRotation(steps, census, CIPHER, SILENT, 2) }
}

describe('the rotation of the stored secrets', () => {
  it('moves each store in batches until none names another key pair', async () => {
    const { rotation } = stores({ first: { old: 5, new: 1 }, second: { old: 1 } })

    const result = await rotation.run()

    expect(result).toMatchObject({
      keyId: 'new',
      stopped: false,
      moved: new Map([
        ['first', 5],
        ['second', 1]
      ]),
      failed: new Map()
    })
    expect((await rotation.check('old')).named).toEqual([])
  })

  it('stops between batches when asked, and a later run moves the rest', async () => {
    const { rotation } = stores({ first: { old: 5 } })
    let asked = 0

    const stopped = await rotation.run(() => asked++ >= 1)

    expect(stopped).toMatchObject({ stopped: true, moved: new Map([['first', 2]]) })
    expect(await rotation.run()).toMatchObject({ stopped: false, moved: new Map([['first', 3]]) })
  })

  it('gives up on a store that is written as fast as it is moved, and goes on with the next', async () => {
    const { rotation } = stores({ busy: { old: 4 }, quiet: { old: 2 } }, 2)
    const writing = await rotation.run()
    expect(writing.failed.get('busy')).toContain('written as fast as they are moved')
    expect(writing.moved.get('busy')).toBeGreaterThan(0)
    expect(writing.moved.has('quiet')).toBe(true)
  })

  it('tells of a failure by its kind alone, since a database error can quote a record', async () => {
    const quoting = Object.assign(new Error('Invalid update, data: { record: "v1.x25519.first.SECRET-CIPHERTEXT" }'), {
      code: 'P2002'
    })
    const steps: RotationStore[] = [{ name: 'broken', rotate: () => Promise.reject(quoting) }]
    const rotation = new SecretRotation(steps, { count: () => Promise.resolve([]) }, CIPHER, SILENT, 2)

    const lines: string[] = []
    expect(await rotationCommand(['run'], rotation, (line) => lines.push(line))).toBe(1)

    expect(lines.join('\n')).toContain('broken: FAILED, Error P2002, its text left out')
    expect(lines.join('\n')).not.toContain('CIPHERTEXT')
    expect(reasonOf(new SecretRefused('no private key of the key id "x"'))).toBe(
      'The secret does not open: no private key of the key id "x"'
    )
    expect(reasonOf('plain')).toBe('Error, its text left out')
  })

  it('refuses a key pair that is not the current one as the one to retire', async () => {
    const { rotation } = stores({ first: { new: 1 } })

    await expect(rotation.check('new')).rejects.toThrow('"new" is the current key pair')
  })

  it('refuses to run when what its public key seals does not open, or opens as another value', async () => {
    const census = { count: () => Promise.resolve([]) }
    const refusing = {
      encrypt: CIPHER.encrypt.bind(CIPHER),
      keyIdOf: CIPHER.keyIdOf.bind(CIPHER),
      decrypt: () => {
        throw new SecretRefused('no private key of the key id "new"')
      }
    }
    const other = { ...refusing, decrypt: () => 'other' }

    await expect(new SecretRotation([], census, refusing, SILENT, 2).run()).rejects.toThrow(
      'cannot open what its public key seals: The secret does not open: no private key of the key id "new"'
    )
    await expect(new SecretRotation([], census, other, SILENT, 2).run()).rejects.toThrow(
      'open what its public key seals as another value'
    )
  })

  it('answers its command by lines of ids and counts, and by an exit code', async () => {
    const { rotation } = stores({ first: { old: 3, new: 2 } })
    const lines: string[] = []
    const write = (line: string): number => lines.push(line)

    expect(await rotationCommand(['check'], rotation, write)).toBe(1)
    expect(lines).toEqual([
      'first: 3 on "old"',
      'first: 2 on "new"',
      'not clear: 3 records name a key pair other than the current; keep its private key'
    ])
    lines.length = 0
    expect(await rotationCommand(['run'], rotation, write, () => true)).toBe(1)
    expect(lines.at(-1)).toBe('stopped on request: run it again to move the rest to "new"')
    lines.length = 0
    expect(await rotationCommand(['run'], rotation, write)).toBe(0)
    expect(lines.at(-1)).toContain('done: run "check"')
    lines.length = 0
    expect(await rotationCommand(['check'], rotation, write)).toBe(0)
    expect(lines.at(-1)).toBe('clear: no record names a key pair other than the current; the current key pair is "new"')
  })

  it.each([[[]], [['move']], [['run', 'now']], [['check', 'a', 'b']]])('says how it is used on %j', async (args) => {
    const lines: string[] = []

    expect(await rotationCommand(args, stores({}).rotation, (line) => lines.push(line))).toBe(2)
    expect(lines).toEqual([ROTATION_USAGE])
  })

  it('tells of the stores that failed when the run is not done', async () => {
    const steps: RotationStore[] = [
      { name: 'lost', rotate: () => Promise.reject(new SecretRefused('no private key of the key id "x"')) }
    ]
    const rotation = new SecretRotation(steps, { count: () => Promise.resolve([]) }, CIPHER, SILENT, 2)
    const lines: string[] = []

    expect(await rotationCommand(['run'], rotation, (line) => lines.push(line))).toBe(1)
    expect(lines.at(-1)).toContain('not done: what is left stays on its older key pair')
  })
})
