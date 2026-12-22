import type { PostBlock } from '@quaerentor/kernel'
import { MESSAGE_KIND, messagesOf } from '../domain/delivery.js'

/** A post of a run as the landing page keeps it (task 21.11): the language of the bot, the day of the run and the text in Telegram's HTML. */
export interface RunSample {
  readonly language: string
  readonly madeAt: string
  readonly body: string
}

/** What a run kept of its post: the blocks of the first destination's post, and the bot's language. */
export interface StoredRunPost {
  readonly language: string
  readonly createdAt: Date
  readonly blocks: readonly PostBlock[]
  readonly media?: { readonly kind: 'photo' | 'video'; readonly url: string }
}

export interface RunPostSource {
  /** The post of a run, or nothing when the run is unknown or wrote none. */
  postOfRun(runId: string): Promise<StoredRunPost | undefined>
}

/** Why a run's post cannot be a sample. */
export class RunSampleRefused extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RunSampleRefused'
  }
}

/** The samples of the landing page from the posts of real runs, made by the operator's command `landing-sample`. */
export class RunSamples {
  constructor(private readonly posts: RunPostSource) {}

  async of(runId: string): Promise<RunSample> {
    const post = await this.posts.postOfRun(runId)
    if (post === undefined)
      throw new RunSampleRefused('No run with this id wrote a post, or the retention has emptied it.')
    const messages = messagesOf(post.blocks, post.media)
    const [first, ...rest] = messages
    // A sample is one text message: a post of several, or with media, does not fit the landing page's card
    if (first?.kind !== MESSAGE_KIND.Text || rest.length > 0) {
      throw new RunSampleRefused('The post is not one text message: run the bot with fewer items and no picture.')
    }
    return { language: post.language, madeAt: post.createdAt.toISOString().slice(0, 10), body: first.body }
  }
}
