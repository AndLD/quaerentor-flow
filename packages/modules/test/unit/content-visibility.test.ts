import { jest } from '@jest/globals'
import { CONTENT_KEY, PERMISSION, type Permission } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import { USER_ACCESS, type User } from '../../src/accounts/index.js'
import type { ContentVisibilityRepository } from '../../src/site/application/content-visibility-repository.js'
import { ContentVisibility, type SessionLookup } from '../../src/site/application/content-visibility.js'
import { sameKey, type ContentVisibilityRecord } from '../../src/site/application/content-access.js'

const KEY = CONTENT_KEY.SocialProject
/** What an admin who may preview sees of the bots library, which no one switched. */
const LIBRARY_PREVIEW = { key: CONTENT_KEY.BotsLibrary, access: 'preview' }
const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1'
const AT = new Date('2026-12-23T10:00:00Z')

class MemoryRepository implements ContentVisibilityRepository {
  records: ContentVisibilityRecord[] = []
  failing = false
  all(): Promise<ContentVisibilityRecord[]> {
    return this.failing ? Promise.reject(new Error('the store is down')) : Promise.resolve([...this.records])
  }
  save(record: ContentVisibilityRecord): Promise<void> {
    this.records = [...this.records.filter(({ key }) => !sameKey(key, record.key)), record]
    return Promise.resolve()
  }
  emailsOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    return Promise.resolve(new Map(ids.map((id) => [id, 'admin@example.com'])))
  }
}

const userOf = (overrides: Partial<User> = {}): User =>
  ({ id: ADMIN_ID, access: USER_ACCESS.Active, eraseAt: null, ...overrides }) as User

function contentOf(
  repository: MemoryRepository,
  {
    user = userOf(),
    permissions = [PERMISSION.ContentPreview],
    secondFactor = true,
    lookupFails = false
  }: { user?: User; permissions?: readonly Permission[]; secondFactor?: boolean; lookupFails?: boolean } = {}
): { content: ContentVisibility; logged: jest.Mock<Logger['error']> } {
  const sessions: SessionLookup = {
    userOf: (secret) =>
      lookupFails ? Promise.reject(new Error('down')) : Promise.resolve(secret === 'known' ? user : null),
    hasSecondFactor: () => Promise.resolve(secondFactor)
  }
  const logged = jest.fn<Logger['error']>()
  const logger: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: logged }
  const access = { permissionsOf: (): Promise<readonly Permission[]> => Promise.resolve(permissions) }
  return { content: new ContentVisibility(repository, sessions, access, { now: () => AT }, logger), logged }
}

describe('the visibility of the public content', () => {
  it('hides what no admin switched, from a visitor and from a session that no one holds', async () => {
    const { content } = contentOf(new MemoryRepository())
    expect(await content.accessFor(undefined)).toEqual({ entries: [] })
    expect(await content.accessFor('')).toEqual({ entries: [] })
    expect(await content.accessFor('unknown')).toEqual({ entries: [] })
  })

  it('hides everything when the store cannot be read, says so in the log, and still previews for an admin', async () => {
    const repository = new MemoryRepository()
    await repository.save({ key: KEY, visible: true, changedAt: AT, changedBy: ADMIN_ID })
    repository.failing = true
    const { content, logged } = contentOf(repository)
    expect(await content.accessFor(undefined)).toEqual({ entries: [] })
    expect(await content.accessFor('known')).toEqual({ entries: [{ key: KEY, access: 'preview' }, LIBRARY_PREVIEW] })
    expect(logged).toHaveBeenCalled()
    await expect(content.states(true)).rejects.toThrow('the store is down')
  })

  it.each([
    ['holds another permission', { permissions: [PERMISSION.ContentManage] }],
    ['is blocked', { user: userOf({ access: USER_ACCESS.Blocked }) }],
    ['waits for approval', { user: userOf({ access: USER_ACCESS.Waiting }) }],
    ['is being deleted', { user: userOf({ eraseAt: AT }) }],
    ['did not pass the second factor', { secondFactor: false }],
    ['has a session or a role that cannot be read', { lookupFails: true }]
  ])('does not preview for a person who %s', async (_why, options) => {
    const { content } = contentOf(new MemoryRepository(), options)
    expect(await content.accessFor('known')).toEqual({ entries: [] })
  })

  it('previews a hidden entry for an admin who may, and shows a visible one as visible to all', async () => {
    const repository = new MemoryRepository()
    const { content } = contentOf(repository)
    expect(await content.accessFor('known')).toEqual({ entries: [{ key: KEY, access: 'preview' }, LIBRARY_PREVIEW] })
    const made = await content.set(KEY, true, ADMIN_ID)
    expect(made).toEqual({
      key: KEY,
      visible: true,
      changedAt: AT.toISOString(),
      changedBy: { id: ADMIN_ID, email: 'admin@example.com' }
    })
    expect(await content.accessFor(undefined)).toEqual({ entries: [{ key: KEY, access: 'visible' }] })
    await content.set(KEY, false, ADMIN_ID)
    expect(await content.accessFor(undefined)).toEqual({ entries: [] })
  })

  it('names who switched an entry to an admin who may switch it only, and answers a switch from what it kept', async () => {
    const repository = new MemoryRepository()
    const { content } = contentOf(repository)
    await content.set(KEY, true, ADMIN_ID)

    expect((await content.states(true)).entries[0]?.changedBy).toEqual({ id: ADMIN_ID, email: 'admin@example.com' })
    expect((await content.states(false)).entries[0]).toEqual({
      key: KEY,
      visible: true,
      changedAt: AT.toISOString(),
      changedBy: null
    })

    // The switch is kept, and so is answered, when the store cannot be read again or the name cannot be found
    repository.failing = true
    repository.emailsOf = () => Promise.reject(new Error('down'))
    expect(await content.set(KEY, false, ADMIN_ID)).toEqual({
      key: KEY,
      visible: false,
      changedAt: AT.toISOString(),
      changedBy: { id: ADMIN_ID, email: null }
    })
  })

  it('has no one to name for an entry that was kept with no admin', async () => {
    const repository = new MemoryRepository()
    repository.records = [{ key: KEY, visible: true, changedAt: AT, changedBy: null }]
    const { content } = contentOf(repository)

    expect((await content.states(true)).entries[0]).toEqual({
      key: KEY,
      visible: true,
      changedAt: AT.toISOString(),
      changedBy: null
    })
  })

  it('lists an entry that no admin switched as hidden, with no time and no one', async () => {
    const { content } = contentOf(new MemoryRepository())

    expect((await content.states(true)).entries).toEqual([
      { key: KEY, visible: false, changedAt: null, changedBy: null },
      { key: CONTENT_KEY.BotsLibrary, visible: false, changedAt: null, changedBy: null }
    ])
  })
})
