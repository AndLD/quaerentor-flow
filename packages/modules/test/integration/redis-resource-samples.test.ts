import { MINUTE_MS, RAW_SAMPLES_KEPT_MS } from '@quaerentor/kernel'
import { RedisResourceSamples } from '../../src/queue/index.js'

const start = new Date('2026-12-21T12:00:30Z')
const at = (seconds: number): Date => new Date(start.getTime() + seconds * 1000)

describe('the samples on Redis', () => {
  let samples: RedisResourceSamples
  let number = 0

  beforeEach(() => {
    number += 1
    samples = new RedisResourceSamples(
      process.env['TEST_REDIS_URL'] ?? '',
      `test-${process.env['JEST_WORKER_ID'] ?? '1'}-samples-${String(number)}`
    )
  })

  afterEach(async () => {
    await samples.close()
  })

  it('keeps each sample as taken, and one a minute with the highest of each figure', async () => {
    await samples.record({ at: at(0), values: [10, null, 30, 40] })
    await samples.record({ at: at(10), values: [20, 5, null, 40] })
    await samples.record({ at: at(20), values: [15, null, 31, null] })
    await samples.record({ at: at(40), values: [1, 1, 1, 1] })

    expect((await samples.read(at(-60), 'raw')).map(({ values }) => values)).toEqual([
      [10, null, 30, 40],
      [20, 5, null, 40],
      [15, null, 31, null],
      [1, 1, 1, 1]
    ])
    expect(await samples.read(at(-60), 'minute')).toEqual([
      { at: new Date('2026-12-21T12:00:00Z'), values: [20, 5, 31, 40] },
      { at: new Date('2026-12-21T12:01:00Z'), values: [1, 1, 1, 1] }
    ])
    expect(await samples.read(at(35), 'raw')).toHaveLength(1)
  })

  it('lets what is older than its keeping go at the next sample: an hour as taken, and 30 days of minutes', async () => {
    await samples.record({ at: at(0), values: [1, 1, 1, 1] })
    await samples.record({ at: new Date(start.getTime() + RAW_SAMPLES_KEPT_MS + 1000), values: [2, 2, 2, 2] })
    expect((await samples.read(at(-60), 'raw')).map(({ values }) => values[0])).toEqual([2])
    expect((await samples.read(at(-60), 'minute')).map(({ values }) => values[0])).toEqual([1, 2])

    await samples.record({ at: new Date(start.getTime() + 31 * 24 * 3600 * 1000), values: [3, 3, 3, 3] })
    expect((await samples.read(at(-60), 'minute')).map(({ values }) => values[0])).toEqual([3])
  })

  it('costs a small part of its 128 MB for 30 days of minutes', async () => {
    const count = 30 * 24 * 60
    const filling = Array.from({ length: count }, (_, minute) => minute)
    // One sample a minute for 30 days, at the sizes of a real server
    // In ordered batches of 200 sent together: one by one it takes two minutes on a loaded machine (I-160)
    const BATCH = 200
    for (let first = 0; first < count; first += BATCH) {
      await Promise.all(
        filling.slice(first, first + BATCH).map((minute) =>
          samples.record({
            at: new Date(start.getTime() - (count - minute) * MINUTE_MS + 31 * 24 * 3600 * 1000),
            values: [1_073_741_824, 134_217_728, 4_294_967_296, 53_687_091_200]
          })
        )
      )
    }
    const bytes = await samples.bytes()
    process.stdout.write(`${JSON.stringify({ minutes: count, bytes })}\n`)
    expect(bytes).toBeLessThan(12 * 1024 * 1024)
  }, 120_000)

  it('fails within seconds while the server does not answer', async () => {
    const offline = new RedisResourceSamples('redis://127.0.0.1:1', 'offline')
    await expect(offline.record({ at: start, values: [1, 1, 1, 1] })).rejects.toThrow()
    await offline.close()
  }, 20_000)
})
