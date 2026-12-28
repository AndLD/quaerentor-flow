import { type Clock, failed, type Result, type SecretPlace, succeeded } from '@quaerentor/kernel'
import {
  digestOfInvitation,
  isInvitationCode,
  newInvitationCode,
  siteAddressOf,
  telegramAddressOf
} from '../domain/invitation-code.js'
import type { ReaderLanguage } from '../domain/reader-language.js'
import type { ReaderRepository, StoredLink } from './reader-repository.js'

/** The token of `ReaderLinks` among the providers. */
export const READER_LINKS = Symbol('ReaderLinks')

/** What seals the code of a link so that it can be shown again: the API's own key (record 0008). */
export interface LinkCipher {
  encrypt(value: string, place: SecretPlace): string
  decrypt(record: string, place: SecretPlace): string
}

/** Where the sealed code of a link is kept: bound to its row, so a record moved to another link does not open. */
const placeOf = (linkId: string): SecretPlace => ({ table: 'reader_links', rowId: linkId, field: 'code' })

/** An invitation link as the admin area lists it: never its code. */
export interface InvitationLink {
  readonly id: string
  readonly botId?: string
  readonly botName?: string
  /** The bot was deleted: the link lets no one in */
  readonly botDeleted: boolean
  /** The language of the bot's posts, for the warning that it differs from the link's */
  readonly botLanguage?: ReaderLanguage
  readonly language: ReaderLanguage
  readonly createdBy?: string
  /** Who made it: their name */
  readonly madeBy?: string
  /** Their email, for an admin who may read users alone */
  readonly madeByEmail?: string
  readonly createdAt: Date
  readonly cancelledAt?: Date
  readonly came: number
}

/** A link with its code, to copy: only for those who may manage the readers. */
export interface ShownLink extends InvitationLink {
  readonly code: string
  /** The address straight to Telegram */
  readonly telegramUrl: string
  /** The address through the website's page (task 27.5), which opens Telegram by itself */
  readonly siteUrl: string
}

/** What anyone who holds a link's code may read of it: where it leads and in which language, and nothing of who made it or who came. */
export interface ReadLink {
  readonly language: ReaderLanguage
  /** The bot's name, where the link is for one bot */
  readonly botName?: string
  readonly telegramUrl: string
}

export const LINK_REFUSAL = {
  /** The service has no Telegram bot to lead to */
  NoServiceBot: 'no-service-bot',
  /** The bot the link is for is not there, was deleted, or is not the maker's own: only the owner of a bot has readers */
  NoSuchBot: 'no-such-bot'
} as const
export type LinkRefusal = (typeof LINK_REFUSAL)[keyof typeof LINK_REFUSAL]

export interface NewInvitation {
  /** The bot whose posts come at once after Start; none for a link of the service */
  readonly botId?: string
  readonly language: ReaderLanguage
  /** The admin who makes it */
  readonly by: string
}

const viewOf = (link: StoredLink): InvitationLink => ({
  id: link.id,
  ...(link.botId !== undefined && { botId: link.botId }),
  ...(link.botName !== undefined && { botName: link.botName }),
  botDeleted: link.botDeleted,
  ...(link.botLanguage !== undefined && { botLanguage: link.botLanguage }),
  language: link.language,
  ...(link.createdBy !== undefined && { createdBy: link.createdBy }),
  ...(link.madeBy !== undefined && { madeBy: link.madeBy }),
  ...(link.madeByEmail !== undefined && { madeByEmail: link.madeByEmail }),
  createdAt: link.createdAt,
  ...(link.cancelledAt !== undefined && { cancelledAt: link.cancelledAt }),
  came: link.came
})

/**
 * The invitation links (phase 27): made, listed, shown again to copy, cancelled, and read by their code. A link never ends and takes any
 * number of people, until it is cancelled. A link for a bot is made by the bot's owner alone, whatever the permission of another admin. Its code is 256 random bits, kept sealed with the API's key to be shown again and as a digest to be
 * found; it opens nothing but becoming a reader. Who may make, show and cancel a link is the route's: `readers.manage`.
 */
export class ReaderLinks {
  constructor(
    private readonly repository: ReaderRepository,
    private readonly cipher: LinkCipher,
    private readonly botName: string,
    private readonly siteUrl: string,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly newCode: () => string = newInvitationCode
  ) {}

  async make({ botId, language, by }: NewInvitation): Promise<Result<ShownLink, LinkRefusal>> {
    if (this.botName === '') return failed(LINK_REFUSAL.NoServiceBot)
    const id = this.newId()
    const code = this.newCode()
    const createdAt = this.clock.now()
    const written = await this.repository.addLink({
      id,
      digest: digestOfInvitation(code),
      sealedCode: this.cipher.encrypt(code, placeOf(id)),
      ...(botId !== undefined && { botId }),
      language,
      createdBy: by,
      createdAt
    })
    if (!written) return failed(LINK_REFUSAL.NoSuchBot)
    const stored = await this.repository.linkById(id)
    if (stored === null) return failed(LINK_REFUSAL.NoSuchBot)
    return succeeded(this.shown(stored, code))
  }

  /** Every link, the newest first, with how many came by it. */
  async list(): Promise<readonly InvitationLink[]> {
    return (await this.repository.links()).map(viewOf)
  }

  /** A link that is not cancelled, with its code to copy again; null for a link that is cancelled or not there, or whose code does not open. */
  async show(id: string): Promise<ShownLink | null> {
    const [stored, sealed] = await Promise.all([this.repository.linkById(id), this.repository.sealedCodeOf(id)])
    if (stored === null || sealed === null || this.botName === '') return null
    try {
      const code = this.cipher.decrypt(sealed, placeOf(id))
      return this.shown(stored, code)
    } catch {
      return null
    }
  }

  private shown(stored: StoredLink, code: string): ShownLink {
    return {
      ...viewOf(stored),
      code,
      telegramUrl: telegramAddressOf(this.botName, code),
      siteUrl: siteAddressOf(this.siteUrl, stored.language, code)
    }
  }

  /** Cancels a link: nobody new comes in by it, and those who came stay. False for one that is not there or was cancelled already. */
  cancel(id: string): Promise<boolean> {
    return this.repository.cancelLink(id, this.clock.now())
  }

  /**
   * The public reading of a link by its code, for the page of an invitation, which needs no sign-in: the language, the bot's name and the address in
   * Telegram. A link that is cancelled, of a deleted bot, or that never was answers alike: null.
   */
  async read(code: string): Promise<ReadLink | null> {
    if (this.botName === '' || !isInvitationCode(code)) return null
    const stored = await this.repository.linkByDigest(digestOfInvitation(code))
    if (stored === null || stored.cancelledAt !== undefined || stored.botDeleted) return null
    return {
      language: stored.language,
      ...(stored.botName !== undefined && { botName: stored.botName }),
      telegramUrl: telegramAddressOf(this.botName, code)
    }
  }
}
