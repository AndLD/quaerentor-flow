import { OneAtATime } from '../../../src/publishing/application/one-at-a-time.js'

describe('OneAtATime', () => {
  it('runs the work of one key in the order asked, and the work of another key at once', async () => {
    const lock = new OneAtATime()
    const done: string[] = []
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })

    const first = lock.run('a', async () => {
      await held
      done.push('first')
    })
    const second = lock.run('a', () => Promise.resolve(done.push('second')))
    await lock.run('b', () => Promise.resolve(done.push('other')))
    expect(done).toEqual(['other'])
    release()
    await Promise.all([first, second])

    expect(done).toEqual(['other', 'first', 'second'])
  })

  it('gives each caller its own result or failure, and goes on after a failure', async () => {
    const lock = new OneAtATime()

    const failed = lock.run('a', () => Promise.reject(new Error('refused')))
    const next = lock.run('a', () => Promise.resolve(2))

    await expect(failed).rejects.toThrow('refused')
    await expect(next).resolves.toBe(2)
  })
})
