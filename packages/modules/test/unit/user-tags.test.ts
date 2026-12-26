import { jest } from '@jest/globals'
import { ConflictException, NotFoundException } from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  PERMISSION,
  saveUserTagSchema,
  USER_TAG_COLOUR,
  USER_TAG_COLOURS,
  USER_TAG_TITLE_MAX,
  type SaveUserTag
} from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/index.js'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import {
  USER_TAG_READER,
  USER_TAG_REFUSAL,
  USER_TAGS,
  UserTags,
  titleKeyOf
} from '../../src/user-tags/application/user-tags.js'
import { UserTagsController } from '../../src/user-tags/interfaces/user-tags.controller.js'
import { UserTagsModule } from '../../src/user-tags/user-tags.module.js'
import { MemoryUserTags } from '../support/memory-user-tags.js'

const NOW = new Date('2026-12-24T10:00:00Z')
const idOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const USER = idOf(1)
const OTHER = idOf(2)
const MISSING = idOf(99)
const save = (title: string, colour: SaveUserTag['colour'] = USER_TAG_COLOUR.Red): SaveUserTag => ({ title, colour })

function setUp(): { tags: UserTags; store: MemoryUserTags; controller: UserTagsController } {
  const store = new MemoryUserTags()
  store.users.add(USER)
  store.users.add(OTHER)
  let next = 100
  const tags = new UserTags(store, { now: () => NOW }, () => idOf((next += 1)))
  return { tags, store, controller: new UserTagsController(tags) }
}

describe('the tags of users', () => {
  it('are made, listed by title with how many users hold each, renamed and recoloured', async () => {
    const { tags } = setUp()
    const vip = await tags.create(save('VIP', USER_TAG_COLOUR.Amber))
    const beta = await tags.create(save('Beta tester', USER_TAG_COLOUR.Blue))
    if (!vip.ok || !beta.ok) throw new Error('not made')
    await tags.put(USER, vip.value.id)
    await tags.put(OTHER, vip.value.id)

    expect(await tags.list()).toEqual([
      { ...beta.value, users: 0, reviewRules: 0 },
      { ...vip.value, users: 2, reviewRules: 0 }
    ])
    expect(await tags.all()).toEqual([beta.value, vip.value])
    expect(await tags.update(vip.value.id, save('Friend', USER_TAG_COLOUR.Teal))).toEqual({
      ok: true,
      value: { id: vip.value.id, title: 'Friend', colour: 'teal' }
    })
    // The rename stays on the users who hold it
    expect(await tags.tagsOf(USER)).toEqual([{ id: vip.value.id, title: 'Friend', colour: 'teal' }])
    expect(await tags.update(MISSING, save('X'))).toEqual({ ok: false, error: USER_TAG_REFUSAL.TagNotFound })
  })

  it('have a title once whatever its case, on a new tag and on a rename, and the same tag may keep its title in another case', async () => {
    const { tags } = setUp()
    const first = await tags.create(save('VIP'))
    const second = await tags.create(save('Press'))
    if (!first.ok || !second.ok) throw new Error('not made')

    expect(await tags.create(save('vip'))).toEqual({ ok: false, error: USER_TAG_REFUSAL.TitleTaken })
    expect(await tags.create(save('  Vip '))).toEqual({ ok: false, error: USER_TAG_REFUSAL.TitleTaken })
    expect(await tags.update(second.value.id, save('vIp'))).toEqual({ ok: false, error: USER_TAG_REFUSAL.TitleTaken })
    expect((await tags.update(first.value.id, save('Vip', USER_TAG_COLOUR.Pink))).ok).toBe(true)
    // Cyrillic titles are compared in lower case too
    expect((await tags.create(save('Друзі'))).ok).toBe(true)
    expect(await tags.create(save('друзі'))).toEqual({ ok: false, error: USER_TAG_REFUSAL.TitleTaken })
    expect(titleKeyOf('  Друзі ')).toBe('друзі')
  })

  it('are put on a user once and taken from them, several on one user, noting whether anything changed', async () => {
    const { tags } = setUp()
    const vip = await tags.create(save('VIP'))
    const press = await tags.create(save('Press'))
    if (!vip.ok || !press.ok) throw new Error('not made')

    const put = await tags.put(USER, vip.value.id)
    expect(put).toMatchObject({ ok: true, value: { changed: true, tag: vip.value, tags: [vip.value] } })
    expect(await tags.put(USER, vip.value.id)).toMatchObject({ ok: true, value: { changed: false } })
    await tags.put(USER, press.value.id)
    expect(await tags.tagsOf(USER)).toEqual([press.value, vip.value])

    expect(await tags.take(USER, vip.value.id)).toMatchObject({
      ok: true,
      value: { changed: true, tags: [press.value] }
    })
    expect(await tags.take(USER, vip.value.id)).toMatchObject({ ok: true, value: { changed: false } })
    expect(await tags.tagsOf(OTHER)).toEqual([])
  })

  it('are refused for a user or a tag that is not there', async () => {
    const { tags } = setUp()
    const vip = await tags.create(save('VIP'))
    if (!vip.ok) throw new Error('not made')

    expect(await tags.put(MISSING, vip.value.id)).toEqual({ ok: false, error: USER_TAG_REFUSAL.UserNotFound })
    expect(await tags.put(USER, MISSING)).toEqual({ ok: false, error: USER_TAG_REFUSAL.TagNotFound })
    expect(await tags.take(USER, MISSING)).toEqual({ ok: false, error: USER_TAG_REFUSAL.TagNotFound })
    expect(await tags.take(MISSING, vip.value.id)).toEqual({ ok: false, error: USER_TAG_REFUSAL.UserNotFound })
  })

  it('are deleted from every user who held one, and the users stay', async () => {
    const { tags, store } = setUp()
    const vip = await tags.create(save('VIP'))
    const press = await tags.create(save('Press'))
    if (!vip.ok || !press.ok) throw new Error('not made')
    await tags.put(USER, vip.value.id)
    await tags.put(OTHER, vip.value.id)
    await tags.put(USER, press.value.id)

    expect(await tags.delete(vip.value.id)).toEqual({ ok: true, value: { tag: vip.value, users: 2 } })
    expect(await tags.tagsOf(USER)).toEqual([press.value])
    expect(await tags.tagsOf(OTHER)).toEqual([])
    expect(store.users.size).toBe(2)
    expect(await tags.delete(vip.value.id)).toEqual({ ok: false, error: USER_TAG_REFUSAL.TagNotFound })
  })

  it('are read by other modules through one port: the tags of a user and every tag', async () => {
    const { tags } = setUp()
    const vip = await tags.create(save('VIP'))
    if (!vip.ok) throw new Error('not made')
    await tags.put(USER, vip.value.id)

    const provider = Reflect.getMetadata('providers', UserTagsModule) as { provide: unknown; useExisting?: unknown }[]
    expect(provider.find(({ provide }) => provide === USER_TAG_READER)?.useExisting).toBe(USER_TAGS)
    expect(Reflect.getMetadata('exports', UserTagsModule)).toEqual([USER_TAG_READER])
    expect(Object.keys(Object.getOwnPropertyDescriptors(Object.getPrototypeOf(tags)))).toEqual(
      expect.arrayContaining(['tagsOf', 'all'])
    )
    expect(await tags.tagsOf(USER)).toEqual([vip.value])
    expect(await tags.all()).toEqual([vip.value])
  })

  it('are made over the store by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', UserTagsModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === USER_TAGS)

    expect(provider?.useFactory?.({}, { now: () => NOW })).toBeInstanceOf(UserTags)
  })
})

describe('the contract of a tag', () => {
  it('has about twenty colours, each once, and a title of 1 to 40 characters once trimmed', () => {
    expect(USER_TAG_COLOURS.length).toBeGreaterThanOrEqual(15)
    expect(USER_TAG_COLOURS.length).toBeLessThanOrEqual(20)
    expect(new Set(USER_TAG_COLOURS).size).toBe(USER_TAG_COLOURS.length)
    expect(saveUserTagSchema.parse({ title: '  VIP ', colour: 'red' })).toEqual({ title: 'VIP', colour: 'red' })
    expect(saveUserTagSchema.safeParse({ title: '   ', colour: 'red' }).success).toBe(false)
    expect(saveUserTagSchema.safeParse({ title: 'x'.repeat(USER_TAG_TITLE_MAX + 1), colour: 'red' }).success).toBe(
      false
    )
    expect(saveUserTagSchema.safeParse({ title: 'x'.repeat(USER_TAG_TITLE_MAX), colour: 'red' }).success).toBe(true)
    expect(saveUserTagSchema.safeParse({ title: 'VIP', colour: '#ff0000' }).success).toBe(false)
    expect(saveUserTagSchema.safeParse({ title: 'VIP', colour: 'red', extra: 1 }).success).toBe(false)
  })
})

describe('a tag that a rule of the review names (task 25.10)', () => {
  it('is not deleted until the rule lets it go, and the controller answers 409 with its own code', async () => {
    const { tags, store, controller } = setUp()
    const made = await tags.create(save('VIP'))
    if (!made.ok) throw new Error('not made')
    store.inRules.add(made.value.id)

    expect(await tags.delete(made.value.id)).toEqual({ ok: false, error: USER_TAG_REFUSAL.InUse })
    expect((await tags.list())[0]?.reviewRules).toBe(1)
    await expect(controller.delete(made.value.id, jest.fn())).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.UserTagInUse }
    })
    expect(await tags.all()).toEqual([made.value])

    store.inRules.delete(made.value.id)
    expect(await tags.delete(made.value.id)).toMatchObject({ ok: true })
  })
})

describe('the controller of the tags of users', () => {
  it('answers the routes and turns a refusal into the HTTP error of it', async () => {
    const { controller } = setUp()

    const made = await controller.create(save('VIP', USER_TAG_COLOUR.Amber))
    await expect(controller.create(save('vip'))).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.UserTagTitleTaken }
    })
    await expect(controller.create(save('vip'))).rejects.toBeInstanceOf(ConflictException)
    await expect(controller.list()).resolves.toEqual({ tags: [{ ...made, users: 0, reviewRules: 0 }] })
    await expect(controller.update(made.id, save('VIP', USER_TAG_COLOUR.Teal))).resolves.toMatchObject({
      colour: 'teal'
    })
    await expect(controller.update(MISSING, save('Other'))).rejects.toBeInstanceOf(NotFoundException)
    expect(() => controller.update('nope', save('Other'))).toThrow(NotFoundException)

    const note = jest.fn()
    await expect(controller.put(USER, made.id, note)).resolves.toEqual({ tags: [{ ...made, colour: 'teal' }] })
    expect(note).toHaveBeenCalledWith({ changed: true, title: 'VIP' })
    await expect(controller.put(MISSING, made.id, note)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.put(USER, MISSING, note)).rejects.toBeInstanceOf(NotFoundException)
    expect(() => controller.put('nope', made.id, note)).toThrow(NotFoundException)
    expect(() => controller.take(USER, 'nope', note)).toThrow(NotFoundException)
    await expect(controller.take(USER, made.id, note)).resolves.toEqual({ tags: [] })

    await controller.put(OTHER, made.id, note)
    const deleted = jest.fn()
    await expect(controller.delete(made.id, deleted)).resolves.toEqual({ deleted: true, users: 1 })
    expect(deleted).toHaveBeenCalledWith({ title: 'VIP', colour: 'teal', users: 1 })
    await expect(controller.delete(made.id, deleted)).rejects.toBeInstanceOf(NotFoundException)
  })

  it('needs users.view to read and users.manage to change, and logs every change with its action', () => {
    const named = (handler: string): readonly string[] =>
      requiredOf(UserTagsController, Reflect.get(UserTagsController.prototype, handler) as object)
    expect(named('list')).toEqual([PERMISSION.UsersView])
    for (const handler of ['create', 'update', 'delete', 'put', 'take'])
      expect(named(handler)).toEqual([PERMISSION.UsersManage])

    const action = (handler: string): string | undefined =>
      auditedOf(Reflect.get(UserTagsController.prototype, handler) as object)?.action
    expect(action('create')).toBe(AUDIT_ACTION.UserTagCreate)
    expect(action('update')).toBe(AUDIT_ACTION.UserTagUpdate)
    expect(action('delete')).toBe(AUDIT_ACTION.UserTagDelete)
    expect(action('put')).toBe(AUDIT_ACTION.UserTagPut)
    expect(action('take')).toBe(AUDIT_ACTION.UserTagTake)
    expect(action('list')).toBeUndefined()
  })

  it('tells the log the tag with its colour, the title of one deleted, and a tag put on a user or taken only when it changed one', () => {
    const call = (rest: Record<string, unknown>): never =>
      ({ params: {}, body: undefined, answer: undefined, note: {}, ...rest }) as never
    const target = (handler: string, rest: Record<string, unknown>): unknown =>
      auditedOf(Reflect.get(UserTagsController.prototype, handler) as object)?.of(call(rest))
    const tag = { id: idOf(7), title: 'VIP', colour: 'red' }

    expect(target('create', { answer: tag })).toEqual({
      type: 'user_tag',
      id: tag.id,
      change: { title: 'VIP', colour: 'red' }
    })
    expect(target('update', { answer: tag })).toMatchObject({ id: tag.id })
    expect(target('delete', { params: { tagId: tag.id }, note: { title: 'VIP', users: 2 } })).toEqual({
      type: 'user_tag',
      id: tag.id,
      change: { title: 'VIP', users: 2 }
    })
    expect(target('delete', {})).toMatchObject({ id: null })
    const params = { userId: USER, tagId: tag.id }
    expect(target('put', { params, note: { changed: true, title: 'VIP' } })).toEqual({
      type: 'user',
      id: USER,
      change: { tag: 'put', tagId: tag.id, title: 'VIP' }
    })
    expect(target('take', { params, note: { changed: true, title: 'VIP' } })).toMatchObject({
      change: { tag: 'taken' }
    })
    expect(target('put', { params, note: { changed: false, title: 'VIP' } })).toBeNull()
    expect(target('take', { note: { changed: true } })).toMatchObject({ id: null })
    expect(target('take', { params, note: {} })).toBeNull()
  })
})
