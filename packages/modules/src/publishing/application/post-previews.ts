import type { PostPreview, PostPreviewRequest } from '@quaerentor/contracts'
import { type Clock, DomainRuleViolation, failed, type Result, succeeded } from '@quaerentor/kernel'
import { renderSamplePost } from '../../writing/index.js'
import { messagesOf } from '../domain/delivery.js'

/** The token of `PostPreviews` among the providers. */
export const POST_PREVIEWS = Symbol('PostPreviews')

/**
 * The preview of a template (task 12.7): the messages that a channel would get of a post with sample items, written and split by the code of a
 * run's post. Nothing is stored, sent or asked of the language model.
 */
export class PostPreviews {
  constructor(private readonly clock: Clock) {}

  /** The messages, or why the post cannot be sent: a line that no message holds. */
  of(request: PostPreviewRequest): Result<PostPreview, string> {
    try {
      const { blocks, media } = renderSamplePost(request, this.clock.now())
      return succeeded({ messages: messagesOf(blocks, media).map(({ kind, body }) => ({ kind, body })) })
    } catch (error) {
      if (error instanceof DomainRuleViolation) return failed(error.message)
      throw error
    }
  }
}
