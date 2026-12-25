import { failed, type Result, succeeded } from '@quaerentor/kernel'
import {
  USER_TAG_REFUSAL,
  type StoredUserTag,
  type UserTagRefusal,
  type UserTagStore
} from '../../src/user-tags/application/user-tags.js'

/** The tags of users and who holds which, in memory, with the unique title key that the store keeps. */
export class MemoryUserTags implements UserTagStore {
  readonly tags = new Map<string, StoredUserTag>()
  /** The ids of the tags of each user. */
  readonly held = new Map<string, Set<string>>()
  /** The users that exist. */
  readonly users = new Set<string>()
  /** The tags that a rule of the review names, as the key of the database holds them. */
  readonly inRules = new Set<string>()

  private byTitle(): StoredUserTag[] {
    return [...this.tags.values()].sort((a, b) => a.titleKey.localeCompare(b.titleKey))
  }

  list(): ReturnType<UserTagStore['list']> {
    return Promise.resolve(
      this.byTitle().map((tag) => ({
        ...tag,
        users: [...this.held.values()].filter((ids) => ids.has(tag.id)).length,
        reviewRules: this.inRules.has(tag.id) ? 1 : 0
      }))
    )
  }

  find(id: string): Promise<StoredUserTag | null> {
    return Promise.resolve(this.tags.get(id) ?? null)
  }

  create(tag: StoredUserTag): Promise<boolean> {
    if ([...this.tags.values()].some(({ titleKey }) => titleKey === tag.titleKey)) return Promise.resolve(false)
    this.tags.set(tag.id, tag)
    return Promise.resolve(true)
  }

  update(change: Parameters<UserTagStore['update']>[0]): Promise<UserTagRefusal | null> {
    const tag = this.tags.get(change.id)
    if (tag === undefined) return Promise.resolve(USER_TAG_REFUSAL.TagNotFound)
    if ([...this.tags.values()].some(({ id, titleKey }) => id !== change.id && titleKey === change.titleKey)) {
      return Promise.resolve(USER_TAG_REFUSAL.TitleTaken)
    }
    this.tags.set(change.id, { ...tag, ...change })
    return Promise.resolve(null)
  }

  delete(id: string): Promise<Result<number, UserTagRefusal>> {
    if (this.inRules.has(id)) return Promise.resolve(failed(USER_TAG_REFUSAL.InUse))
    if (!this.tags.delete(id)) return Promise.resolve(failed(USER_TAG_REFUSAL.TagNotFound))
    let users = 0
    for (const ids of this.held.values()) if (ids.delete(id)) users += 1
    return Promise.resolve(succeeded(users))
  }

  tagsOf(userId: string): Promise<readonly StoredUserTag[]> {
    const ids = this.held.get(userId) ?? new Set<string>()
    return Promise.resolve(this.byTitle().filter(({ id }) => ids.has(id)))
  }

  put(userId: string, tagId: string): Promise<Result<boolean, UserTagRefusal>> {
    if (!this.users.has(userId)) return Promise.resolve(failed(USER_TAG_REFUSAL.UserNotFound))
    if (!this.tags.has(tagId)) return Promise.resolve(failed(USER_TAG_REFUSAL.TagNotFound))
    const ids = this.held.get(userId) ?? new Set<string>()
    const changed = !ids.has(tagId)
    this.held.set(userId, ids.add(tagId))
    return Promise.resolve(succeeded(changed))
  }

  take(userId: string, tagId: string): Promise<Result<boolean, UserTagRefusal>> {
    if (!this.users.has(userId)) return Promise.resolve(failed(USER_TAG_REFUSAL.UserNotFound))
    return Promise.resolve(succeeded(this.held.get(userId)?.delete(tagId) ?? false))
  }
}
