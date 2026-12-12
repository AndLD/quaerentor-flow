import { retentionCutoff } from '../../../src/publishing/domain/retention-cutoff.js'

describe('retentionCutoff', () => {
  it('is the retention period before now', () => {
    expect(retentionCutoff(new Date('2026-12-05T09:00:00Z'), 3).toISOString()).toBe('2026-12-02T09:00:00.000Z')
    expect(retentionCutoff(new Date('2026-12-05T09:00:00Z'), 1).toISOString()).toBe('2026-12-04T09:00:00.000Z')
  })
})
