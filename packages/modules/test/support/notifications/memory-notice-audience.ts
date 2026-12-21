import type { NoticeAudience } from '../../../src/notifications/application/notice-audience.js'

/** The active accounts in memory, by their ids. */
export class MemoryNoticeAudience implements NoticeAudience {
  constructor(private readonly ids: readonly string[]) {}

  count(): Promise<number> {
    return Promise.resolve(this.ids.length)
  }

  idsAfter(after: string | undefined, limit: number): Promise<readonly string[]> {
    const sorted = [...this.ids].sort()
    return Promise.resolve(sorted.filter((id) => after === undefined || id > after).slice(0, limit))
  }
}
