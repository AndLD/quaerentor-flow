import type { AdminPostList, AdminPostSearch, AdminPostStatistics } from '@quaerentor/contracts'
import type { PostStatistics, Publications } from '../../publishing/index.js'
import type { AdminPostStore } from './admin-post-store.js'
import { actingAs } from './bot-admin.js'

export const ADMIN_POSTS = Symbol('AdminPosts')

/** How many posts a page of the list holds. */
export const ADMIN_POSTS_PAGE_SIZE = 20

/**
 * The posts of every bot for the admins (task 13.5): the recent ones, their take-down and resend, and what happened per period and channel.
 * An admin acts through the owner's own service, so that the runner does for them what it does for the owner.
 */
export class AdminPosts {
  constructor(
    private readonly store: AdminPostStore,
    private readonly publications: Pick<Publications, 'resend' | 'takeDown'>,
    private readonly figures: Pick<PostStatistics, 'of'>
  ) {}

  async search({ search = '', after }: AdminPostSearch): Promise<AdminPostList> {
    const found = await this.store.page(
      search,
      after === undefined ? null : { at: new Date(after.at), runId: after.runId },
      ADMIN_POSTS_PAGE_SIZE + 1
    )
    const posts = found.slice(0, ADMIN_POSTS_PAGE_SIZE)
    const last = posts.at(-1)
    return {
      posts: posts.map((post) => ({ ...post, at: post.at.toISOString(), destinations: [...post.destinations] })),
      next: found.length > posts.length && last !== undefined ? { at: last.at.toISOString(), runId: last.runId } : null
    }
  }

  statistics(): Promise<AdminPostStatistics> {
    return this.figures.of(null)
  }

  /** False when there is no such bot or the run is not its own. */
  async takeDown(adminId: string, botId: string, runId: string): Promise<boolean> {
    const ownerId = await this.store.ownerOf(botId)
    return ownerId !== null && (await this.publications.takeDown(actingAs(ownerId), botId, runId, adminId))
  }

  async resend(adminId: string, botId: string, runId: string): Promise<boolean> {
    const ownerId = await this.store.ownerOf(botId)
    return ownerId !== null && (await this.publications.resend(actingAs(ownerId), botId, runId, adminId))
  }
}
