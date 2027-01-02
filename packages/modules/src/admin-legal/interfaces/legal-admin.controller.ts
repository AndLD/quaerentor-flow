import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  UnprocessableEntityException
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  LEGAL_DOCUMENTS,
  type LegalAdmin,
  type LegalCancelled,
  type LegalDocument,
  type LegalPublished,
  PERMISSION,
  type PublishLegal,
  publishLegalSchema
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { CurrentUser, LegalVersionRefused, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { LEGAL_ADMIN, type LegalAdminPages } from '../application/legal-admin.js'

const CANCELLED: LegalCancelled = { cancelled: true }

const documentOf = (value: string): LegalDocument => {
  const known = LEGAL_DOCUMENTS.find((document) => document === value)
  if (known === undefined) throw new NotFoundException('No such legal page')
  return known
}

/** What the log keeps of a publication: the page, the version, when it takes effect and the summary, never the texts. */
const publishedAudited = ({ params, body, answer }: AuditedCall): AuditedTarget => {
  const published = answer as LegalPublished
  return {
    type: AUDIT_TARGET.Legal,
    id: `${params['document'] ?? ''}:${published.version}`,
    change: {
      effectiveAt: published.effectiveAt,
      summary: (body as PublishLegal).summary,
      ...((body as PublishLegal).alsoByEmail !== undefined && { alsoByEmail: (body as PublishLegal).alsoByEmail })
    }
  }
}

const cancelledAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Legal,
  id: `${params['document'] ?? ''}:${params['version'] ?? ''}`
})

/** The legal pages in the admin area (task 14.11): every route is for `legal.manage`, and each change is in the audit log. */
@Controller('admin/legal')
export class LegalAdminController {
  constructor(@Inject(LEGAL_ADMIN) private readonly legal: LegalAdminPages) {}

  @Get()
  @Requires(PERMISSION.LegalManage)
  read(): Answer<LegalAdmin> {
    return this.legal.read()
  }

  @Post(':document')
  @Requires(PERMISSION.LegalManage)
  @Audited(AUDIT_ACTION.LegalPublish, publishedAudited)
  async publish(
    @Param('document') document: string,
    @Body(new ZodValidationPipe(publishLegalSchema)) body: PublishLegal,
    @CurrentUser() admin: User
  ): Promise<LegalPublished> {
    try {
      return await this.legal.publish(
        documentOf(document),
        admin.id,
        body.texts,
        body.summary,
        body.effectiveAt,
        body.alsoByEmail
      )
    } catch (error) {
      if (error instanceof LegalVersionRefused) {
        throw error.reason === 'too_far'
          ? new UnprocessableEntityException({ code: API_ERROR_CODE.LegalVersionTooFar, message: error.message })
          : new ConflictException({ code: API_ERROR_CODE.LegalVersionNotNewer, message: error.message })
      }
      throw error
    }
  }

  @Delete(':document/:version')
  @Requires(PERMISSION.LegalManage)
  @Audited(AUDIT_ACTION.LegalCancel, cancelledAudited)
  async cancel(@Param('document') document: string, @Param('version') version: string): Promise<LegalCancelled> {
    const result = await this.legal.cancel(documentOf(document), version)
    if (result === 'not_found') throw new NotFoundException('No such version')
    if (result === 'took_effect')
      throw new ConflictException({
        code: API_ERROR_CODE.LegalVersionTookEffect,
        message: 'The version took effect and is kept'
      })
    return CANCELLED
  }
}
