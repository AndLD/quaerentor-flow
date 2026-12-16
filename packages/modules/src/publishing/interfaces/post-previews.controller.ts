import { BadRequestException, Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common'
import {
  API_ERROR_CODE,
  type PostPreview,
  type PostPreviewRequest,
  postPreviewRequestSchema
} from '@quaerentor/contracts'
import { SignedIn } from '../../accounts/index.js'
import { ZodValidationPipe } from '../../nest/index.js'
import { POST_PREVIEWS, type PostPreviews } from '../application/post-previews.js'

/** The preview of a post (the route `previewPost` of the contracts). */
@Controller('post-previews')
@UseGuards(SignedIn)
export class PostPreviewsController {
  constructor(@Inject(POST_PREVIEWS) private readonly previews: PostPreviews) {}

  @Post()
  @HttpCode(200)
  preview(@Body(new ZodValidationPipe(postPreviewRequestSchema)) body: PostPreviewRequest): PostPreview {
    const preview = this.previews.of(body)
    if (!preview.ok) throw new BadRequestException({ code: API_ERROR_CODE.ValidationFailed, message: preview.error })
    return preview.value
  }
}
