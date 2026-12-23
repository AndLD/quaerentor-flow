import {
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type DeletionCancelled,
  type DeletionErased,
  PERMISSION,
  type PendingDeletionList
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import {
  Audited,
  AuditRefusal,
  type AuditedCall,
  type AuditedTarget,
  type AuditRefuser,
  Requires
} from '../../access/index.js'
import { rethrowAccountError } from '../../accounts/index.js'
import { type Answer, TELL_TO, Tells } from '../../nest/index.js'
import {
  DELETION_REFUSAL,
  type DeletionRefusal,
  PENDING_DELETIONS,
  type PendingDeletions
} from '../application/pending-deletions.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such deletion')
  return value
}

/** Nothing when the action was done, or the HTTP error of its refusal. */
function done(result: Result<void, DeletionRefusal>): void {
  if (result.ok) return
  if (result.error === DELETION_REFUSAL.IsAdmin) {
    throw new ConflictException({
      code: API_ERROR_CODE.UserIsAdmin,
      message: 'An account that holds a role is erased only after its roles are taken'
    })
  }
  throw new NotFoundException('No such deletion')
}

const userAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.User,
  id: params['userId'] ?? null
})

/** The deletions of accounts that wait (task 13.11): every route needs `users.deletion`. */
@Controller('admin/deletions')
@Requires(PERMISSION.UsersDeletion)
export class PendingDeletionsController {
  constructor(@Inject(PENDING_DELETIONS) private readonly deletions: PendingDeletions) {}

  @Get()
  list(): Answer<PendingDeletionList> {
    return this.deletions.list().then((deletions) => ({ deletions }))
  }

  @Post(':userId/erase')
  @HttpCode(200)
  @Audited(AUDIT_ACTION.DeletionEraseNow, userAudited)
  erase(@Param('userId') userId: string, @AuditRefusal() refused: AuditRefuser): Answer<DeletionErased> {
    const id = idOf(userId)
    return this.deletions.eraseNow(id).then(
      (result) => {
        done(result)
        return { erased: true as const }
      },
      (error: unknown) => {
        // The erasure is due from the moment it began, so that the next pass finishes it: the log keeps who began it, though the pool did not answer
        refused({ type: AUDIT_TARGET.User, id })
        return rethrowAccountError(error)
      }
    )
  }

  @Delete(':userId')
  @Tells(NOTIFICATION_KIND.DeletionCancelled, TELL_TO.Subject)
  @Audited(AUDIT_ACTION.DeletionCancel, userAudited)
  cancel(@Param('userId') userId: string): Answer<DeletionCancelled> {
    return this.deletions.cancel(idOf(userId)).then((result) => {
      done(result)
      return { cancelled: true as const }
    })
  }
}
