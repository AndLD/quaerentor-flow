import type { Logger } from '@quaerentor/kernel'
import type { Clock } from '@quaerentor/kernel'
import type { Person, Reader } from '../domain/reader.js'
import { READER_STATE } from '../domain/reader.js'
import { digestOfInvitation, isInvitationCode } from '../domain/invitation-code.js'
import { readerLanguageOf } from '../domain/reader-language.js'
import { ARRIVAL, type ReaderRepository } from './reader-repository.js'
import { type ReaderReply, readerReplyText, type ReplyPlaces } from '../domain/replies.js'

/** What a person's message to the service's bot is, as far as readers go. */
export type Said = 'start' | 'stop' | 'other'

/**
 * The service's bot with a reader (phase 27): what it says to a person who presses Start by an invitation, and to one who writes to it later
 * and has no account. Each answer is a text in the reader's language; none names a command to stop.
 */
export class ReaderChat {
  constructor(
    private readonly repository: ReaderRepository,
    private readonly places: ReplyPlaces,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  /** Whether a `start` parameter is an invitation's, and not the one-time code of a user's own joining. */
  isInvitation(code: string): boolean {
    return isInvitationCode(code)
  }

  /**
   * Start by the code of an invitation. A link that is cancelled, unknown or of a deleted bot answers alike, in the language of the person's
   * phone; a removed person is not let in and is marked as wanting to return; anyone else is a reader whatever the number of presses at once.
   */
  async invited(person: Person, code: string): Promise<string> {
    const link = await this.repository.linkByDigest(digestOfInvitation(code))
    if (link === null || link.cancelledAt !== undefined || link.botDeleted) {
      return this.text('ended', readerLanguageOf(person.phoneLanguage))
    }
    const admitted = await this.repository
      .admit({
        person,
        linkId: link.id,
        ...(link.botId !== undefined && { botId: link.botId }),
        language: link.language,
        now: this.clock.now()
      })
      .catch((error: unknown) => {
        // The link or its bot was erased between the reading and the writing: the person is told what an erased link says
        this.log.warn({ err: error }, 'a reader could not be admitted')
        return null
      })
    if (admitted === null) return this.text('ended', readerLanguageOf(person.phoneLanguage))
    const { outcome, reader } = admitted
    if (outcome === ARRIVAL.Removed) return this.text('removed', reader.language)
    this.log.info({ outcome }, 'a reader pressed Start by an invitation')
    return this.text('joined', reader.language)
  }

  /**
   * What a person who is a reader wrote beyond an invitation: a plain Start, `/stop` or anything else. Null where the person is no reader, so
   * that the bot answers as it did before. The labels are read again, and a removed person who pressed Start is marked as wanting to return.
   */
  async wrote(person: Person, said: Said): Promise<string | null> {
    const reader = await this.repository.noted(person, said === 'start')
    if (reader === null) return null
    return this.text(this.replyTo(reader, said), reader.language)
  }

  /** A message of a person whose chat is joined to an account: the labels of the reader they also are are read again, and a removed one who pressed Start is marked. */
  async touched(person: Person, pressedStart: boolean): Promise<void> {
    await this.repository.noted(person, pressedStart)
  }

  private replyTo({ state }: Reader, said: Said): ReaderReply {
    if (state === READER_STATE.Removed) return 'removed'
    if (said === 'stop') return 'stopped'
    return said === 'start' && state === READER_STATE.Active ? 'joined' : 'contact'
  }

  private text(reply: ReaderReply, language: Reader['language']): string {
    return readerReplyText(reply, language, this.places)
  }
}
