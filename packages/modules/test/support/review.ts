import type { Holding } from '../../src/bots-library/application/review-rules.js'

/** A review that holds for no one: what the library is with nothing set, which is how it starts. */
export const NEVER_REVIEWED = {
  holdingFor: (): Promise<Holding> =>
    Promise.resolve({ review: false, reviewUpdates: false, basis: 'unpaid', rule: null })
}

/** The admins' notices of a bot that waits, kept to be read. */
export class RecordingAdminNotices {
  readonly told: {
    readonly kind: string
    readonly params?: Readonly<Record<string, string | number>>
    readonly key?: string
  }[] = []

  tellAdmins(notice: {
    readonly kind: string
    readonly params?: Readonly<Record<string, string | number>>
    readonly key?: string
  }): Promise<void> {
    this.told.push(notice)
    return Promise.resolve()
  }
}
