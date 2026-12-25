import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  saveSiteTextsSchema,
  sitePhotoUploadSchema,
  siteQuestionsSchema,
  siteSamplesSchema,
  siteTestimonialsSchema,
  siteTextScopeSchema,
  type SaveSiteTexts,
  type SiteChange,
  type SiteContent as SiteContentAnswer,
  type SiteQuestion,
  type SiteSamples,
  type SiteTestimonial
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { SITE_CONTENT, type SiteContent } from '../application/site-content.js'
import { rethrowSiteError } from './site-error.js'

const textsAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: `texts:${params['scope'] ?? ''}`,
  // The keys of the texts that were set, not their words: the words are the store's, and the log stays short
  change: { keys: Object.keys((body as SaveSiteTexts).texts) }
})

const listAudited =
  (id: string) =>
  ({ body }: AuditedCall): AuditedTarget => ({
    type: AUDIT_TARGET.Content,
    id,
    change: { entries: (body as { entries: unknown[] | null }).entries?.length ?? null }
  })

const samplesAudited = ({ body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: 'samples',
  change: { hidden: (body as SiteSamples).hidden }
})

const photoAudited = (): AuditedTarget => ({ type: AUDIT_TARGET.Content, id: 'photo', change: {} })

/** The words of the website in the admin area (task 14.10): every route is for `content.manage`, none is cached, and each change is in the audit log. */
@Controller('admin/site-content')
export class AdminSiteContentController {
  constructor(@Inject(SITE_CONTENT) private readonly content: SiteContent) {}

  @Get()
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  read(): Answer<SiteContentAnswer> {
    return this.content.content()
  }

  @Put('texts/:scope')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteTexts, textsAudited)
  saveTexts(
    @Param('scope') scope: string,
    @Body(new ZodValidationPipe(saveSiteTextsSchema)) { texts }: SaveSiteTexts,
    @CurrentUser() admin: User
  ): Answer<SiteChange> {
    const known = siteTextScopeSchema.safeParse(scope)
    if (!known.success) throw new NotFoundException('No such content')
    return this.content.saveTexts(known.data, texts, admin.id).catch(rethrowSiteError)
  }

  @Put('questions')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteQuestions, listAudited('questions'))
  saveQuestions(
    @Body(new ZodValidationPipe(siteQuestionsSchema)) { entries }: { entries: SiteQuestion[] | null },
    @CurrentUser() admin: User
  ): Answer<SiteChange> {
    return this.content.saveQuestions(entries, admin.id).catch(rethrowSiteError)
  }

  @Put('testimonials')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteTestimonials, listAudited('testimonials'))
  saveTestimonials(
    @Body(new ZodValidationPipe(siteTestimonialsSchema)) { entries }: { entries: SiteTestimonial[] | null },
    @CurrentUser() admin: User
  ): Answer<SiteChange> {
    return this.content.saveTestimonials(entries, admin.id).catch(rethrowSiteError)
  }

  @Put('samples')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteSamples, samplesAudited)
  saveSamples(
    @Body(new ZodValidationPipe(siteSamplesSchema)) samples: SiteSamples,
    @CurrentUser() admin: User
  ): Answer<SiteChange> {
    return this.content.saveSamples(samples, admin.id).catch(rethrowSiteError)
  }

  @Post('photos')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SitePhoto, photoAudited)
  uploadPhoto(
    @Body(new ZodValidationPipe(sitePhotoUploadSchema)) { image }: { image: string }
  ): Answer<{ key: string }> {
    return this.content.uploadPhoto(image).catch(rethrowSiteError)
  }
}
