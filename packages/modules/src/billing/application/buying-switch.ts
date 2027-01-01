import { type AdminBuying, BUYING, type SetBuying } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { UserTagReader } from '../../user-tags/index.js'
import type { BillingStore } from './billing-store.js'

/** The token of `BuyingSwitch` among the providers. */
export const BUYING_SWITCH = Symbol('BuyingSwitch')

/** Why a setting of the switch was refused. */
export const BUYING_REFUSAL = { TagNotFound: 'tag-not-found' } as const
export type BuyingRefusal = (typeof BUYING_REFUSAL)[keyof typeof BUYING_REFUSAL]

/**
 * The switch of buying (billing, Payments): closed by default, open for the people with a chosen tag (the owner and the gateway's reviewer pay
 * before anyone else), or open to everyone. It holds at once, with no deployment, and every checkout and every bigger plan asks it.
 */
export class BuyingSwitch {
  constructor(
    private readonly store: Pick<BillingStore, 'buying' | 'saveBuying'>,
    private readonly tags: UserTagReader,
    private readonly clock: Clock
  ) {}

  /** Whether a person may buy now: nobody while closed, a signed-in user with the tag while open for a tag, everyone while open. */
  async isOpenFor(userId: string | null): Promise<boolean> {
    const { position, tagId } = await this.store.buying()
    if (position === BUYING.Everyone) return true
    if (position === BUYING.Closed || userId === null || tagId === null) return false
    return (await this.tags.tagsOf(userId)).some((tag) => tag.id === tagId)
  }

  async forAdmin(): Promise<AdminBuying> {
    const { position, tagId, changedAt, changedBy } = await this.store.buying()
    const tag = tagId === null ? undefined : (await this.tags.all()).find(({ id }) => id === tagId)
    return {
      position,
      tag: tag === undefined ? null : { id: tag.id, title: tag.title },
      changedAt: changedAt?.toISOString() ?? null,
      changedBy
    }
  }

  /** Sets the switch; refused for a tag that is not there. */
  async set({ position, tagId }: SetBuying, adminId: string): Promise<Result<AdminBuying, BuyingRefusal>> {
    if (tagId !== null && !(await this.tags.all()).some(({ id }) => id === tagId)) {
      return failed(BUYING_REFUSAL.TagNotFound)
    }
    await this.store.saveBuying(position, tagId, adminId, this.clock.now())
    return succeeded(await this.forAdmin())
  }
}
