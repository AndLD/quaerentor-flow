import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UnprocessableEntityException
} from '@nestjs/common'
import {
  type AdminLibraryEntry,
  type AdminLibraryList,
  type AdminLibrarySearch,
  adminLibrarySearchSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type EditLibraryEntry,
  editLibraryEntrySchema,
  PERMISSION,
  type ReviewLibraryEntry,
  reviewLibraryEntrySchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { z } from 'zod'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LIBRARY_ADMIN_REFUSAL, type LibraryAdminRefusal } from '../application/library-admin.js'
import { LIBRARY_REVIEW, type LibraryReview } from '../application/library-review.js'

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such entry')
  return value
}

/** The answer of a change, or the HTTP error of its refusal. */
function answerOf<Value>(result: Result<Value, LibraryAdminRefusal>): Value {
  if (result.ok) return result.value
  switch (result.error) {
    case LIBRARY_ADMIN_REFUSAL.BadAddress:
      throw new UnprocessableEntityException({
        code: API_ERROR_CODE.SourceAddress,
        message: 'A feed address must be an HTTPS URL, and a site a domain name'
      })
    case LIBRARY_ADMIN_REFUSAL.Conflict:
    case LIBRARY_ADMIN_REFUSAL.FeedAnswers:
      throw new ConflictException(
        'Another entry has this address, or the entry is an outlet, whose address is its domain'
      )
    case LIBRARY_ADMIN_REFUSAL.NotFound:
      throw new NotFoundException('No such entry')
  }
}

/** The host of an address: what the log keeps of it, as the rest of an address may carry a key. */
function hostOf(address: string): string | null {
  return URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`)?.host ?? null
}

const entryAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.LibraryEntry,
  id: params['entryId'] ?? null,
  change: body === undefined ? {} : (body as Record<string, unknown>)
})

/** What an edit of an entry leaves in the log: the fields it changes, the host of a new address, never the address. */
const editAudited = ({ params, body }: AuditedCall): AuditedTarget => {
  const { name, address, tags } = (body ?? {}) as Partial<EditLibraryEntry>
  return {
    type: AUDIT_TARGET.LibraryEntry,
    id: params['entryId'] ?? null,
    change: {
      ...(name !== undefined && { name }),
      ...(address !== undefined && { host: hostOf(address) }),
      ...(tags !== undefined && { tags })
    }
  }
}

/** The review of the library in the admin area (task 13.13): each route names the permission it needs. */
@Controller('admin/library')
export class LibraryReviewController {
  constructor(@Inject(LIBRARY_REVIEW) private readonly review: LibraryReview) {}

  /** By a body, so that a search is in no address and no log of one. */
  @Post('search')
  @HttpCode(200)
  @Requires(PERMISSION.LibraryManage, PERMISSION.LibraryReview)
  search(@Body(new ZodValidationPipe(adminLibrarySearchSchema)) body: AdminLibrarySearch): Answer<AdminLibraryList> {
    return this.review.entries(body)
  }

  @Put(':entryId/review')
  @Requires(PERMISSION.LibraryReview)
  @Audited(AUDIT_ACTION.LibraryReview, entryAudited)
  decide(
    @Param('entryId') entryId: string,
    @Body(new ZodValidationPipe(reviewLibraryEntrySchema)) { approved }: ReviewLibraryEntry
  ): Answer<AdminLibraryEntry> {
    return this.review.decide(idOf(entryId), approved).then(answerOf)
  }

  @Put(':entryId')
  @Requires(PERMISSION.LibraryManage)
  @Audited(AUDIT_ACTION.LibraryEntryEdit, editAudited)
  edit(
    @Param('entryId') entryId: string,
    @Body(new ZodValidationPipe(editLibraryEntrySchema)) body: EditLibraryEntry
  ): Answer<AdminLibraryEntry> {
    return this.review.edit(idOf(entryId), body).then(answerOf)
  }
}
