import {
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  UnprocessableEntityException,
  Body,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type PublishReview,
  publishReviewSchema,
  type ReviewPreview,
  type Run
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { runAnswerOf } from '../../runs/index.js'
import { POST_REVIEWS, type PostReviews, REVIEW_FAILURE, type ReviewFailure } from '../application/post-reviews.js'

/** The HTTP error of a decision that did not happen, with the code the pages tell the user by. */
function refusal(failure: ReviewFailure): Error {
  switch (failure.kind) {
    case REVIEW_FAILURE.Decided:
      return new ConflictException({
        code: API_ERROR_CODE.ReviewDecided,
        message: 'The post was published, discarded or expired already'
      })
    case REVIEW_FAILURE.NoLiveChannel:
      return new ConflictException({
        code: API_ERROR_CODE.ReviewNoLiveChannel,
        message: 'None of the channels the post was built for is live now'
      })
    case REVIEW_FAILURE.EditRefused:
      return new UnprocessableEntityException({
        code: API_ERROR_CODE.ReviewEditRefused,
        message: `The text of the post cannot be sent as it is: ${failure.reason}`,
        destinationId: failure.destinationId
      })
    default:
      return new NotFoundException('No such post that waits for review')
  }
}

/** A run's post that waits for review (the routes `publishReview` and `discardReview` of the contracts): its user alone decides it. */
@Controller('bots/:botId/runs/:runId/review')
@UseGuards(SignedIn)
export class PostReviewsController {
  constructor(@Inject(POST_REVIEWS) private readonly reviews: PostReviews) {}

  @Post('publish')
  @HttpCode(200)
  publish(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string,
    @Body(new ZodValidationPipe(publishReviewSchema)) body: PublishReview
  ): Answer<{ queued: true }> {
    return this.reviews.publish(user, botId, runId, body).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return { queued: true as const }
    })
  }

  @Post('preview')
  @HttpCode(200)
  preview(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string,
    @Body(new ZodValidationPipe(publishReviewSchema)) body: PublishReview
  ): Answer<ReviewPreview> {
    return this.reviews.preview(user, botId, runId, body).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return result.value
    })
  }

  @Post('discard')
  @HttpCode(200)
  discard(@CurrentUser() user: User, @Param('botId') botId: string, @Param('runId') runId: string): Answer<Run> {
    return this.reviews.discard(user, botId, runId).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return runAnswerOf(result.value)
    })
  }
}
