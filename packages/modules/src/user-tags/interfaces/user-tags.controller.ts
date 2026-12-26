import {
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Body
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type SaveUserTag,
  saveUserTagSchema,
  type UserTag,
  type UserTagDeleted,
  type UserTagList,
  type UserTagsOfUser
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import {
  Audited,
  type AuditedCall,
  AuditNote,
  type AuditNoter,
  type AuditedTarget,
  Requires
} from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  USER_TAG_REFUSAL,
  USER_TAGS,
  type UserTagRefusal,
  type UserTags,
  type UserTagsChanged
} from '../application/user-tags.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string, what: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException(`No such ${what}`)
  return value
}

/** The HTTP error of a refused change. */
function refusal(refused: UserTagRefusal): Error {
  switch (refused) {
    case USER_TAG_REFUSAL.TagNotFound:
      return new NotFoundException('No such tag')
    case USER_TAG_REFUSAL.UserNotFound:
      return new NotFoundException('No such user')
    case USER_TAG_REFUSAL.TitleTaken:
      return new ConflictException({
        code: API_ERROR_CODE.UserTagTitleTaken,
        message: 'Another tag has the title, in any case'
      })
    case USER_TAG_REFUSAL.InUse:
      return new ConflictException({
        code: API_ERROR_CODE.UserTagInUse,
        message: 'A rule of the review before the bots library names the tag: take it out of the rule first'
      })
  }
}

/** What a change answers, or the HTTP error of its refusal. */
function kept<Value>(result: Result<Value, UserTagRefusal>): Value {
  if (!result.ok) throw refusal(result.error)
  return result.value
}

/** What the log keeps of a tag made or changed: its title and colour. */
const tagAudited = ({ answer }: AuditedCall): AuditedTarget => {
  const { id, title, colour } = answer as UserTag
  return { type: AUDIT_TARGET.UserTag, id, change: { title, colour } }
}

/**
 * What the log keeps of a tag put on a user or taken from them: the user, and the tag; nothing when the user had it or lacked it already, as
 * nothing changed.
 */
const holdingAudited =
  (kind: 'put' | 'take') =>
  ({ params, note }: AuditedCall): AuditedTarget =>
    note['changed'] === true
      ? {
          type: AUDIT_TARGET.User,
          id: params['userId'] ?? null,
          change: { tag: kind === 'put' ? 'put' : 'taken', tagId: params['tagId'], title: note['title'] }
        }
      : null

/** The tags the admins put on users (task 13.20): reading them needs `users.view`, changing any of them `users.manage`. */
@Controller('admin')
@Requires(PERMISSION.UsersView)
export class UserTagsController {
  constructor(@Inject(USER_TAGS) private readonly tags: UserTags) {}

  @Get('user-tags')
  list(): Answer<UserTagList> {
    return this.tags.list().then((tags) => ({ tags }))
  }

  @Post('user-tags')
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserTagCreate, tagAudited)
  create(@Body(new ZodValidationPipe(saveUserTagSchema)) body: SaveUserTag): Answer<UserTag> {
    return this.tags.create(body).then(kept)
  }

  @Put('user-tags/:tagId')
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserTagUpdate, tagAudited)
  update(
    @Param('tagId') tagId: string,
    @Body(new ZodValidationPipe(saveUserTagSchema)) body: SaveUserTag
  ): Answer<UserTag> {
    return this.tags.update(idOf(tagId, 'tag'), body).then(kept)
  }

  @Delete('user-tags/:tagId')
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserTagDelete, ({ params, note }) => ({
    type: AUDIT_TARGET.UserTag,
    id: params['tagId'] ?? null,
    change: note
  }))
  async delete(@Param('tagId') tagId: string, @AuditNote() note: AuditNoter): Promise<UserTagDeleted> {
    const { tag, users } = kept(await this.tags.delete(idOf(tagId, 'tag')))
    // Once it is gone, nothing says what it was called or whom it was taken from
    note({ title: tag.title, colour: tag.colour, users })
    return { deleted: true as const, users }
  }

  @Put('users/:userId/tags/:tagId')
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserTagPut, holdingAudited('put'))
  put(
    @Param('userId') userId: string,
    @Param('tagId') tagId: string,
    @AuditNote() note: AuditNoter
  ): Answer<UserTagsOfUser> {
    return this.tags.put(idOf(userId, 'user'), idOf(tagId, 'tag')).then((result) => this.answer(kept(result), note))
  }

  @Delete('users/:userId/tags/:tagId')
  @Requires(PERMISSION.UsersManage)
  @Audited(AUDIT_ACTION.UserTagTake, holdingAudited('take'))
  take(
    @Param('userId') userId: string,
    @Param('tagId') tagId: string,
    @AuditNote() note: AuditNoter
  ): Answer<UserTagsOfUser> {
    return this.tags.take(idOf(userId, 'user'), idOf(tagId, 'tag')).then((result) => this.answer(kept(result), note))
  }

  private answer({ tag, tags, changed }: UserTagsChanged, note: AuditNoter): UserTagsOfUser {
    note({ changed, title: tag.title })
    return { tags }
  }
}
