import { USER_TAG_COLOUR } from '@quaerentor/contracts'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaUserAdminStore } from '../../src/admin-users/infrastructure/prisma-user-admin-store.js'
import { USER_TAG_REFUSAL, type StoredUserTag, titleKeyOf } from '../../src/user-tags/application/user-tags.js'
import { PrismaUserTagStore } from '../../src/user-tags/infrastructure/prisma-user-tag-store.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-24T10:00:00Z')
const later = new Date('2026-12-24T11:00:00Z')
const id = (kind: number, n: number): string => `00000000-0000-4000-8000-${String(kind * 100 + n).padStart(12, '0')}`
const USER = id(1, 1)
const OTHER = id(1, 2)
const THIRD = id(1, 3)
const tag = (n: number, title: string, colour: StoredUserTag['colour'] = USER_TAG_COLOUR.Red): StoredUserTag => ({
  id: id(2, n),
  title,
  titleKey: titleKeyOf(title),
  colour,
  createdAt: at,
  updatedAt: at
})

describe('the store of the tags of users', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaUserTagStore

  beforeAll(async () => {
    const test = await createTestDatabase('user_tags')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaUserTagStore(database)
    await database.user.createMany({
      data: [USER, OTHER, THIRD].map((userId, n) => ({
        id: userId,
        email: `user${String(n)}@example.com`,
        language: 'en',
        timeZone: 'Europe/Kyiv',
        createdAt: new Date(at.getTime() + n * 1000)
      }))
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a tag, lists the tags by title with how many users hold each, and finds one by its id', async () => {
    expect(await store.create(tag(2, 'press', USER_TAG_COLOUR.Blue))).toBe(true)
    expect(await store.create(tag(1, 'VIP', USER_TAG_COLOUR.Amber))).toBe(true)
    await store.put(USER, id(2, 1), at)
    await store.put(OTHER, id(2, 1), at)

    expect(await store.list()).toEqual([
      { ...tag(2, 'press', USER_TAG_COLOUR.Blue), users: 0, reviewRules: 0 },
      { ...tag(1, 'VIP', USER_TAG_COLOUR.Amber), users: 2, reviewRules: 0 }
    ])
    expect(await store.find(id(2, 1))).toEqual(tag(1, 'VIP', USER_TAG_COLOUR.Amber))
    expect(await store.find(id(2, 9))).toBeNull()
  })

  it('refuses a title another tag has in any case, on a new tag and on a change, and a change of a tag that is not there', async () => {
    expect(await store.create({ ...tag(3, 'vip'), titleKey: 'vip' })).toBe(false)
    expect(await store.update({ ...tag(2, 'Vip'), updatedAt: later })).toBe(USER_TAG_REFUSAL.TitleTaken)
    expect(await store.update({ ...tag(9, 'Gone'), updatedAt: later })).toBe(USER_TAG_REFUSAL.TagNotFound)
    expect(await store.update({ ...tag(2, 'Press', USER_TAG_COLOUR.Teal), updatedAt: later })).toBeNull()
    expect(await store.find(id(2, 2))).toMatchObject({
      title: 'Press',
      colour: 'teal',
      updatedAt: later,
      createdAt: at
    })
    // A tag keeps its own title in another case
    expect(await store.update({ ...tag(1, 'vip', USER_TAG_COLOUR.Amber), updatedAt: later })).toBeNull()
  })

  it('puts a tag on a user once, takes it, and tells which of the user and the tag is not there', async () => {
    expect(await store.put(THIRD, id(2, 1), at)).toEqual({ ok: true, value: true })
    expect(await store.put(THIRD, id(2, 1), later)).toEqual({ ok: true, value: false })
    expect(await store.put(THIRD, id(2, 2), at)).toEqual({ ok: true, value: true })
    expect((await store.tagsOf(THIRD)).map(({ title }) => title)).toEqual(['Press', 'vip'])
    expect(await store.take(THIRD, id(2, 2))).toEqual({ ok: true, value: true })
    expect(await store.take(THIRD, id(2, 2))).toEqual({ ok: true, value: false })
    expect(await store.put(id(1, 9), id(2, 1), at)).toEqual({ ok: false, error: USER_TAG_REFUSAL.UserNotFound })
    expect(await store.take(id(1, 9), id(2, 1))).toEqual({ ok: false, error: USER_TAG_REFUSAL.UserNotFound })
    expect(await store.put(THIRD, id(2, 9), at)).toEqual({ ok: false, error: USER_TAG_REFUSAL.TagNotFound })
  })

  it('fails as it is where the store fails for another reason than a title taken or a tag that is not there', async () => {
    const broken = new Error('the store is away')
    const failing = new PrismaUserTagStore({
      userTag: { create: () => Promise.reject(broken), update: () => Promise.reject(broken) },
      $transaction: (act: (transaction: unknown) => Promise<unknown>) =>
        act({
          user: { count: () => Promise.resolve(1) },
          userTagAssignment: { createMany: () => Promise.reject(broken) }
        })
    } as unknown as Database)

    await expect(failing.create(tag(5, 'X'))).rejects.toBe(broken)
    await expect(failing.update({ ...tag(5, 'X'), updatedAt: later })).rejects.toBe(broken)
    await expect(failing.put(USER, id(2, 1), at)).rejects.toBe(broken)
  })

  it("is read with a user's page, by title, and filters the list of the users by every tag asked for", async () => {
    const users = new PrismaUserAdminStore(database)
    await store.put(THIRD, id(2, 2), at)

    const everyone = await users.page('', null, 10)
    expect(everyone.map(({ id: userId, tags }) => [userId, tags.map(({ title }) => title)])).toEqual([
      [THIRD, ['Press', 'vip']],
      [OTHER, ['vip']],
      [USER, ['vip']]
    ])
    expect(everyone[0]?.tags[0]).toEqual({ id: id(2, 2), title: 'Press', colour: 'teal' })
    expect((await users.page('', null, 10, [id(2, 1)])).map(({ id: userId }) => userId)).toEqual([THIRD, OTHER, USER])
    expect((await users.page('', null, 10, [id(2, 1), id(2, 2)])).map(({ id: userId }) => userId)).toEqual([THIRD])
    expect(await users.page('', null, 10, [id(2, 1), id(2, 9)])).toEqual([])
    // A filter of the tags and a search narrow each other, and a page follows them both
    expect((await users.page('user1', null, 10, [id(2, 1)])).map(({ id: userId }) => userId)).toEqual([OTHER])
    expect(
      (await users.page('', { createdAt: everyone[0]?.createdAt ?? at, id: THIRD }, 1, [id(2, 1)])).map(
        ({ id: userId }) => userId
      )
    ).toEqual([OTHER])
    expect((await users.find(THIRD))?.user.tags.map(({ title }) => title)).toEqual(['Press', 'vip'])
  })

  it('refuses to delete a tag that a rule of the review names, by the key of the database, and counts the rules', async () => {
    const rule = '00000000-0000-4000-8000-0000000000d1'
    await database.botReviewRule.create({
      data: { id: rule, position: 0, review: true, createdAt: new Date(), updatedAt: new Date() }
    })
    await database.botReviewRuleTag.create({ data: { ruleId: rule, tagId: id(2, 1) } })
    try {
      expect(await store.delete(id(2, 1))).toEqual({ ok: false, error: USER_TAG_REFUSAL.InUse })
      expect((await store.list()).find((tag) => tag.id === id(2, 1))?.reviewRules).toBe(1)
      // Nothing was taken from the users either: the refusal undoes the whole delete
      expect((await store.tagsOf(OTHER)).length).toBe(1)
    } finally {
      await database.botReviewRule.delete({ where: { id: rule } })
    }
  })

  it('deletes a tag with its rows on the users, who stay, and tells how many held it', async () => {
    expect(await store.delete(id(2, 1))).toEqual({ ok: true, value: 3 })
    expect(await store.delete(id(2, 1))).toEqual({ ok: false, error: USER_TAG_REFUSAL.TagNotFound })
    expect(await database.user.count()).toBe(3)
    expect((await store.tagsOf(OTHER)).length).toBe(0)
    expect((await store.tagsOf(THIRD)).map(({ title }) => title)).toEqual(['Press'])
  })

  it('takes the rows of a user with the user when they are deleted', async () => {
    await database.user.delete({ where: { id: THIRD } })
    expect(await database.userTagAssignment.count()).toBe(0)
    expect(await database.userTag.count()).toBe(1)
  })
})
