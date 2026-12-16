import { RequestPacer } from '../../../src/search/infrastructure/google-news/request-pacer.js'

describe('RequestPacer', () => {
  it('keeps the spacing between searches that ask at once', async () => {
    const sleeps: number[] = []
    const pacer = new RequestPacer(
      (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      },
      () => 1000
    )

    await Promise.all([pacer.turn(2000), pacer.turn(2000), pacer.turn(2000)])

    expect(sleeps).toEqual([2000, 4000])
  })
})
