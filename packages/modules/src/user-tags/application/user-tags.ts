import { type SaveUserTag, type UserTag, type UserTagColour, type UserTagWithUsers } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'

/** The token of `UserTags` among the providers. */
export const USER_TAGS = Symbol('UserTags')

/**
 * The token of the port that other modules read the tags of users through (task 13.20): the tags of one user, and every tag of the service. The
 * review of the bots library (task 25.10) decides by it whose bots wait for an admin.
 */
export const USER_TAG_READER = Symbol('UserTagReader')

/** What other modules may ask of the tags of users, and nothing more. */
export interface UserTagReader {
  /** The tags a user holds, by title; none for a user with none or one who is not there. */
  tagsOf(userId: string): Promise<readonly UserTag[]>
  /** Every tag of the service, by title. */
  all(): Promise<readonly UserTag[]>
}

/** Why a change of a tag was refused. */
export const USER_TAG_REFUSAL = {
  TagNotFound: 'tag-not-found',
  UserNotFound: 'user-not-found',
  TitleTaken: 'title-taken',
  /** A rule of the review before the bots library names the tag (task 25.10): it is taken out of the rule first. */
  InUse: 'in-use'
} as const
export type UserTagRefusal = (typeof USER_TAG_REFUSAL)[keyof typeof USER_TAG_REFUSAL]

/** A tag as the store keeps it. */
export interface StoredUserTag {
  readonly id: string
  readonly title: string
  /** The title as it is compared: a title is there once whatever its case. */
  readonly titleKey: string
  readonly colour: UserTagColour
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** The store of the tags of users and of who holds which. */
export interface UserTagStore {
  /** Every tag by title, with how many users hold it and in how many rules of the review before the bots library it stands. */
  list(): Promise<readonly (StoredUserTag & { readonly users: number; readonly reviewRules: number })[]>
  find(id: string): Promise<StoredUserTag | null>
  /** Keeps a new tag; false when another has its title. */
  create(tag: StoredUserTag): Promise<boolean>
  /** Changes a tag's title and colour; not found when there is none of the id, title taken when another has the title. */
  update(tag: Pick<StoredUserTag, 'id' | 'title' | 'titleKey' | 'colour' | 'updatedAt'>): Promise<UserTagRefusal | null>
  /**
   * Deletes a tag and takes it from its users, and tells how many held it; not found when there is none of the id, and in use while a rule of the
   * review names it. The database holds the second whatever two admins do at once: a rule's tag is `ON DELETE RESTRICT`.
   */
  delete(id: string): Promise<Result<number, UserTagRefusal>>
  /** The tags of a user, by title. */
  tagsOf(userId: string): Promise<readonly StoredUserTag[]>
  /** Puts a tag on a user: whether it changed, or which of the two is not there. */
  put(userId: string, tagId: string, at: Date): Promise<Result<boolean, UserTagRefusal>>
  /** Takes a tag from a user: whether it changed, or which of the two is not there. */
  take(userId: string, tagId: string): Promise<Result<boolean, UserTagRefusal>>
}

/** What a title is compared by: trimmed and in lower case, so that "VIP" and "vip" are one. */
export const titleKeyOf = (title: string): string => title.trim().normalize('NFC').toLowerCase()

const tagOf = ({ id, title, colour }: StoredUserTag): UserTag => ({ id, title, colour })

/** A tag as a user holds it, and what a change of their tags tells the log: the tags they hold after it, and whether it changed any. */
export interface UserTagsChanged {
  readonly tag: UserTag
  readonly tags: UserTag[]
  readonly changed: boolean
}

/**
 * The tags the admins put on users (task 13.20): the list of the service and who holds which. They are not the tags of a bot. A user does not
 * read their own tags; the export of their data holds them, and the erasure of the account takes them.
 */
export class UserTags implements UserTagReader {
  constructor(
    private readonly store: UserTagStore,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  /** Every tag by title, each with how many users hold it. */
  async list(): Promise<UserTagWithUsers[]> {
    return (await this.store.list()).map((stored) => ({
      ...tagOf(stored),
      users: stored.users,
      reviewRules: stored.reviewRules
    }))
  }

  async all(): Promise<UserTag[]> {
    return (await this.store.list()).map(tagOf)
  }

  async tagsOf(userId: string): Promise<UserTag[]> {
    return (await this.store.tagsOf(userId)).map(tagOf)
  }

  async find(id: string): Promise<UserTag | null> {
    const found = await this.store.find(id)
    return found && tagOf(found)
  }

  async create({ title, colour }: SaveUserTag): Promise<Result<UserTag, UserTagRefusal>> {
    const now = this.clock.now()
    const tag: StoredUserTag = {
      id: this.newId(),
      title,
      titleKey: titleKeyOf(title),
      colour,
      createdAt: now,
      updatedAt: now
    }
    return (await this.store.create(tag)) ? succeeded(tagOf(tag)) : failed(USER_TAG_REFUSAL.TitleTaken)
  }

  async update(id: string, { title, colour }: SaveUserTag): Promise<Result<UserTag, UserTagRefusal>> {
    const refused = await this.store.update({
      id,
      title,
      titleKey: titleKeyOf(title),
      colour,
      updatedAt: this.clock.now()
    })
    return refused === null ? succeeded({ id, title, colour }) : failed(refused)
  }

  /** Deletes a tag that no rule of the review names; the users stay, and the count tells how many held it. */
  async delete(id: string): Promise<Result<{ readonly tag: UserTag; readonly users: number }, UserTagRefusal>> {
    const found = await this.find(id)
    if (found === null) return failed(USER_TAG_REFUSAL.TagNotFound)
    const deleted = await this.store.delete(id)
    return deleted.ok ? succeeded({ tag: found, users: deleted.value }) : failed(deleted.error)
  }

  /** Puts a tag on a user once. */
  async put(userId: string, tagId: string): Promise<Result<UserTagsChanged, UserTagRefusal>> {
    return this.change(userId, tagId, (tag) => this.store.put(userId, tag.id, this.clock.now()))
  }

  /** Takes a tag from a user. */
  async take(userId: string, tagId: string): Promise<Result<UserTagsChanged, UserTagRefusal>> {
    return this.change(userId, tagId, (tag) => this.store.take(userId, tag.id))
  }

  private async change(
    userId: string,
    tagId: string,
    act: (tag: UserTag) => Promise<Result<boolean, UserTagRefusal>>
  ): Promise<Result<UserTagsChanged, UserTagRefusal>> {
    const tag = await this.find(tagId)
    if (tag === null) return failed(USER_TAG_REFUSAL.TagNotFound)
    const done = await act(tag)
    if (!done.ok) return failed(done.error)
    return succeeded({ tag, tags: await this.tagsOf(userId), changed: done.value })
  }
}
