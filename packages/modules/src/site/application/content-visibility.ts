import {
  CONTENT_KEYS,
  PERMISSION,
  type ContentAccess,
  type ContentKey,
  type ContentState,
  type ContentStateList
} from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { User } from '../../accounts/index.js'
import { USER_ACCESS } from '../../accounts/index.js'
import type { AccessControl } from '../../access/index.js'
import { accessOf, sameKey, type ContentVisibilityRecord } from './content-access.js'
import type { ContentVisibilityRepository } from './content-visibility-repository.js'

/** The token of `ContentVisibility` among the providers. */
export const CONTENT_VISIBILITY = Symbol('ContentVisibility')

/** What the use case needs to know of a request's session: who it is, and whether it passed the authenticator app's challenge. */
export interface SessionLookup {
  userOf(secret: string | undefined): Promise<User | null>
  hasSecondFactor(secret: string | undefined): Promise<boolean>
}

/**
 * Which public content of the website is visible (task 14.14). Nothing is cached here or by the callers: every call reads the store, so that a
 * switch works at once in both directions. What cannot be read is hidden.
 */
export class ContentVisibility {
  constructor(
    private readonly repository: ContentVisibilityRepository,
    private readonly sessions: SessionLookup,
    private readonly access: Pick<AccessControl, 'permissionsOf'>,
    private readonly clock: Clock,
    private readonly logger: Logger
  ) {}

  /**
   * What the person of a session may open. An admin who holds `content.preview` through a session that passed the second factor, as the admin
   * area asks, may open every entry; anyone else the visible ones. A store that cannot be read shows nothing but to such an admin, to whom every
   * entry is a preview.
   */
  async accessFor(secret: string | undefined): Promise<ContentAccess> {
    const [records, canPreview] = await Promise.all([this.recordsOrNone(), this.mayPreview(secret)])
    return accessOf(records, canPreview)
  }

  /**
   * The catalog with each entry's state; a store that cannot be read is an error here, the admin area's to show. Who switched an entry is told
   * to an admin who may switch it only (`withAuthor`): one who may only preview does not learn another admin's email.
   */
  async states(withAuthor: boolean): Promise<ContentStateList> {
    return this.statesOf(await this.repository.all(), withAuthor)
  }

  /** Makes an entry visible or hides it, at once, and says who and when, from what it kept: a failed read after the switch must not hide it from the log. */
  async set(key: ContentKey, visible: boolean, adminId: string): Promise<ContentState> {
    const record = { key, visible, changedAt: this.clock.now(), changedBy: adminId }
    await this.repository.save(record)
    return stateOf(key, [record], await this.emailsOf([record], true))
  }

  private async statesOf(records: readonly ContentVisibilityRecord[], withAuthor: boolean): Promise<ContentStateList> {
    const emails = await this.emailsOf(records, withAuthor)
    return { entries: CONTENT_KEYS.map((key) => stateOf(key, records, emails, withAuthor)) }
  }

  /** The emails of the admins who switched the entries, when they are to be told; a name that cannot be read is no reason to fail what is answered. */
  private async emailsOf(
    records: readonly ContentVisibilityRecord[],
    withAuthor: boolean
  ): Promise<ReadonlyMap<string, string | null>> {
    if (!withAuthor) return new Map()
    const ids = records.flatMap(({ changedBy }) => (changedBy === null ? [] : [changedBy]))
    return this.repository.emailsOf(ids).catch((): ReadonlyMap<string, string | null> => new Map())
  }

  private async recordsOrNone(): Promise<ContentVisibilityRecord[]> {
    try {
      return await this.repository.all()
    } catch (error) {
      this.logger.error(
        { error: String(error) },
        'The visibility of the public content could not be read: it is hidden'
      )
      return []
    }
  }

  private async mayPreview(secret: string | undefined): Promise<boolean> {
    if (secret === undefined || secret === '') return false
    try {
      const user = await this.sessions.userOf(secret)
      if (user === null || user.access !== USER_ACCESS.Active || user.eraseAt !== null) return false
      if (!(await this.access.permissionsOf(user.id)).includes(PERMISSION.ContentPreview)) return false
      return await this.sessions.hasSecondFactor(secret)
    } catch {
      // A session or a role that cannot be read previews nothing
      return false
    }
  }
}

/** An entry's state from what was kept of it; who switched it only when the caller may be told. */
function stateOf(
  key: ContentKey,
  records: readonly ContentVisibilityRecord[],
  emails: ReadonlyMap<string, string | null>,
  withAuthor = true
): ContentState {
  const record = records.find((each) => sameKey(each.key, key))
  const author = withAuthor ? record?.changedBy : null
  return {
    key,
    visible: record?.visible ?? false,
    changedAt: record?.changedAt.toISOString() ?? null,
    changedBy: author == null ? null : { id: author, email: emails.get(author) ?? null }
  }
}
