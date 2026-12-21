import { testWindow, testWritingLaterWait } from '../../../src/runs/domain/test-runs.js'

const HOUR = 60 * 60 * 1000
const at = new Date('2026-12-12T07:00:00Z')

describe("the test run's numbers", () => {
  it('looks at the day before it started, or further back when asked', () => {
    expect(testWindow(at)).toEqual({ from: new Date(at.getTime() - 24 * HOUR), to: at })
    expect(testWindow(at, 168)).toEqual({ from: new Date(at.getTime() - 168 * HOUR), to: at })
  })

  it('tries the writing again after a minute and then three, and no more', () => {
    expect([0, 1, 2].map(testWritingLaterWait)).toEqual([60_000, 180_000, undefined])
  })
})
