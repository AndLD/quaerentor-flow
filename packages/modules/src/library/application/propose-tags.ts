import { API_KEY_PROVIDER, libraryTagsSchema, type LibraryTags } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { z } from 'zod'
import type { UserKeys } from '../../accounts/index.js'
import { LanguageModelFailed, LanguageModelUnavailable } from '../../writing/index.js'
import type { LibraryRepository } from './library-repository.js'

/** The language model, as the library asks it: one structured answer. */
export interface TagModel {
  generateStructured<Answer>(request: {
    readonly instruction: string
    readonly input: string
    readonly answer: z.ZodType<Answer>
  }): Promise<Answer>
}

/** The model of a user's key. */
export interface TagModels {
  modelOf(apiKey: string): TagModel
}

/** What the model is asked for a new entry of the library. */
export const TAGS_INSTRUCTION = [
  'You tag one news source of a shared library: a feed, a website domain or a news outlet.',
  'The input is JSON with its kind, its address and its name.',
  'Give in topics at most five short topics it covers, in English and lower case; in country the country it is about or from, in English,',
  'or null; in language the language it writes in, in English, or null; in content its kind of content (news, analysis, blog, official,',
  'sports, business and the like), or null. Never guess beyond what the address and the name say.'
].join(' ')

/**
 * The tags the model proposes for an entry a user added (product: the library of sources), with that user's key of Gemini, in a runner
 * (only the runners open the keys, record 0008). A user with no key, or a model that gives no usable answer, leaves the entry without tags,
 * which the admins set; an outage of the model is tried again by the queue.
 */
export class ProposeTags {
  constructor(
    private readonly repository: LibraryRepository,
    private readonly keys: UserKeys,
    private readonly models: TagModels,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  async propose(entryId: string, userId: string): Promise<void> {
    const entry = await this.repository.get(entryId)
    if (entry === null) return
    const key = await this.keys.keyOf(userId, API_KEY_PROVIDER.Gemini)
    if (key === null) {
      this.log.info({ entryId }, 'the user has no key of Gemini: the entry waits for its tags')
      return
    }
    let tags: LibraryTags
    try {
      tags = await this.models.modelOf(key).generateStructured({
        instruction: TAGS_INSTRUCTION,
        input: JSON.stringify({ kind: entry.kind, address: entry.address, name: entry.name }),
        answer: libraryTagsSchema
      })
    } catch (error) {
      // An outage of the model is tried again by the queue; an answer that cannot be used leaves the tags to the admins
      if (!(error instanceof LanguageModelFailed) || error instanceof LanguageModelUnavailable) throw error
      this.log.warn({ entryId, reason: error.message }, 'no tags were proposed')
      return
    }
    await this.repository.setTags(entryId, tags, this.clock.now())
  }
}
