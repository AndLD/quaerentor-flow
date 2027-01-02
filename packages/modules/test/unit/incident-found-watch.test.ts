import { EMPTY_RUNS, foundAlarmOf, ITEMS_DROP } from '../../src/runs/domain/found-watch.js'

describe('the watch of what a bot’s scheduled runs find (task 18.3)', () => {
  it('tells of nothing before a run is done', () => {
    expect(foundAlarmOf([])).toBeNull()
  })

  it('tells of runs that found nothing three times in a row, and not twice', () => {
    expect(foundAlarmOf([0, 0, 0])).toBe(EMPTY_RUNS)
    expect(foundAlarmOf([0, 0, 0, 12, 10])).toBe(EMPTY_RUNS)
    expect(foundAlarmOf([0, 0])).toBeNull()
    expect(foundAlarmOf([0, 0, 4])).toBeNull()
  })

  it('tells of items below 30% of the average of the runs before', () => {
    expect(foundAlarmOf([2, 10, 10, 10])).toBe(ITEMS_DROP)
    expect(foundAlarmOf([3, 10, 10, 10])).toBeNull()
    expect(foundAlarmOf([0, 10, 10, 10])).toBe(ITEMS_DROP)
  })

  it('makes no average of fewer than three runs before, nor of runs that found nothing', () => {
    expect(foundAlarmOf([1, 10, 10])).toBeNull()
    expect(foundAlarmOf([1, 0, 0, 0])).toBeNull()
  })
})
