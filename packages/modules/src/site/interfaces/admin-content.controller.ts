import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Put } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  type Permission,
  contentKeySchema,
  setContentVisibilitySchema,
  type ContentState,
  type ContentStateList,
  type SetContentVisibility
} from '@quaerentor/contracts'
import { Audited, HeldPermissions, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { CONTENT_VISIBILITY, type ContentVisibility } from '../application/content-visibility.js'

/** The public content in the admin area (task 14.14): the catalog with each entry's state, and the switch of one. */
@Controller('admin/content')
export class AdminContentController {
  constructor(@Inject(CONTENT_VISIBILITY) private readonly content: ContentVisibility) {}

  @Get()
  @Requires(PERMISSION.ContentVisibility, PERMISSION.ContentPreview)
  @Header('Cache-Control', 'no-store')
  list(@HeldPermissions() held: readonly Permission[]): Answer<ContentStateList> {
    return this.content.states(held.includes(PERMISSION.ContentVisibility))
  }

  @Put(':key')
  @Requires(PERMISSION.ContentVisibility)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.ContentVisibility, ({ params, body }) => ({
    type: AUDIT_TARGET.Content,
    id: params['key'] ?? null,
    change: body as SetContentVisibility
  }))
  set(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(setContentVisibilitySchema)) { visible }: SetContentVisibility,
    @CurrentUser() admin: User
  ): Answer<ContentState> {
    const known = contentKeySchema.safeParse(key)
    if (!known.success) throw new NotFoundException('No such content')
    return this.content.set(known.data, visible, admin.id)
  }
}
