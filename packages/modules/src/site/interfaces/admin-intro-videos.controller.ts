import type { IncomingMessage } from 'node:http'
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req
} from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  introVideoDraftSchema,
  saveIntroVideoSchema,
  PERMISSION,
  siteVideoFileKindSchema,
  type AdminIntroVideos,
  type IntroVideoDraft,
  type SaveIntroVideo,
  type SiteVideoFile
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  INTRO_VIDEOS,
  type IntroVideos,
  UPLOAD_SILENCE_LIMIT_MS,
  UPLOAD_TIME_LIMIT_MS
} from '../application/intro-videos.js'
import { rethrowSiteError } from './site-error.js'

const fileAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: 'video-file',
  change: { kind: params['kind'] ?? null }
})

const createAudited = ({ body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: 'video',
  change: {
    created: (body as IntroVideoDraft).name,
    computerPlayer: (body as IntroVideoDraft).computerPlayer,
    phonePlayer: (body as IntroVideoDraft).phonePlayer
  }
})

const saveAudited = ({ params, body }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: `video:${params['id'] ?? ''}`,
  change: {
    name: (body as SaveIntroVideo).name,
    languages: (body as SaveIntroVideo).languages,
    // None is the player chosen beforehand, which is worked out and not kept
    computerPlayer: (body as SaveIntroVideo).computerPlayer,
    phonePlayer: (body as SaveIntroVideo).phonePlayer
  }
})

const deleteAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: `video:${params['id'] ?? ''}`,
  change: { deleted: true }
})

const discardAudited = ({ params }: AuditedCall): AuditedTarget => ({
  type: AUDIT_TARGET.Content,
  id: 'video-file',
  change: { discarded: params['name'] ?? null }
})

/** The length that an upload says, or none when it says none or says what is no whole number of bytes. */
function declaredLength(request: IncomingMessage): number | null {
  const header = request.headers['content-length']
  return typeof header === 'string' && /^\d{1,12}$/.test(header) ? Number(header) : null
}

/** The intro videos of the landing page in the admin area (I-166): every route is for `content.manage`, none is cached, and each change is in the audit log. */
@Controller('admin/site-content')
export class AdminIntroVideosController {
  constructor(@Inject(INTRO_VIDEOS) private readonly videos: IntroVideos) {}

  @Get('videos')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  list(): Answer<AdminIntroVideos> {
    return this.videos.list()
  }

  /** The raw bytes of a file are the body: they go to the storage as they arrive, under a time limit of their own. */
  @Post('video-files/:kind')
  @HttpCode(200)
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteVideoFile, fileAudited)
  upload(@Param('kind') kind: string, @Req() request: IncomingMessage): Promise<SiteVideoFile> {
    const known = siteVideoFileKindSchema.safeParse(kind)
    if (!known.success) return Promise.reject(new NotFoundException('No such kind of file'))
    // The server's own limit for a request is raised to this one (the app's setup); a silent connection is cut sooner
    request.socket.setTimeout(UPLOAD_SILENCE_LIMIT_MS, () => request.destroy())
    // The longest the whole upload may take, whatever the storage is doing meanwhile
    const deadline = new AbortController()
    const timer = setTimeout(() => {
      deadline.abort()
      request.destroy()
    }, UPLOAD_TIME_LIMIT_MS)
    return this.videos
      .upload(known.data, request, declaredLength(request), request.headers['content-type'], deadline.signal)
      .catch(rethrowSiteError)
      .finally(() => {
        clearTimeout(timer)
      })
  }

  @Delete('video-files/:name')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteVideoFile, discardAudited)
  async discard(@Param('name') name: string): Promise<AdminIntroVideos> {
    await this.videos.discard(name).catch(rethrowSiteError)
    return this.videos.list().catch(rethrowSiteError)
  }

  @Post('videos')
  @HttpCode(200)
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteVideo, createAudited)
  create(
    @Body(new ZodValidationPipe(introVideoDraftSchema)) draft: IntroVideoDraft,
    @CurrentUser() admin: User
  ): Answer<AdminIntroVideos> {
    return this.videos.create(draft, admin.id).catch(rethrowSiteError)
  }

  @Put('videos/:id')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteVideo, saveAudited)
  save(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(saveIntroVideoSchema)) { revision, ...input }: SaveIntroVideo,
    @CurrentUser() admin: User
  ): Answer<AdminIntroVideos> {
    return this.videos.save(id, input, admin.id, revision).catch(rethrowSiteError)
  }

  @Delete('videos/:id')
  @Requires(PERMISSION.ContentManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SiteVideo, deleteAudited)
  remove(@Param('id') id: string, @CurrentUser() admin: User): Answer<AdminIntroVideos> {
    return this.videos.remove(id, admin.id).catch(rethrowSiteError)
  }
}
