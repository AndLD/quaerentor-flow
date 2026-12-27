import { SecretRefused, type SecretCipher, type SecretPlace } from '@quaerentor/kernel'
import { z } from 'zod'

export const INVITATION_LINKS = Symbol('InvitationLinks')

const placeOf = (invitationId: string): SecretPlace => ({
  table: 'bot_invitations',
  rowId: invitationId,
  field: 'link'
})

const WORD = 'invitation'
const idSchema = z.uuid()

/**
 * The links of the invitations to a bot, as the links that stop the emails are (`UnsubscribeLinks`): a link holds the invitation's id and, sealed with the
 * key of the sessions at a place of its own, a word that only the service can seal for that id. Nothing is stored, so the store holds no link that can be
 * read; any number of links of an invitation can be made again, for a copy or for the email, and all end with the invitation. A link lets nobody in by
 * itself: only the confirmed account with the invited email accepts.
 */
export class InvitationLinks {
  constructor(
    private readonly cipher: Pick<SecretCipher, 'encrypt' | 'decrypt'>,
    private readonly siteUrl: string
  ) {}

  tokenOf(invitationId: string): string {
    return `${invitationId}.${this.cipher.encrypt(WORD, placeOf(invitationId))}`
  }

  /** The invitation a token stands for, or null for one that was not made here, was changed, or is another's. */
  read(token: string): string | null {
    const dot = token.indexOf('.')
    const id = idSchema.safeParse(token.slice(0, dot))
    if (dot < 0 || !id.success) return null
    try {
      return this.cipher.decrypt(token.slice(dot + 1), placeOf(id.data)) === WORD ? id.data : null
    } catch (error) {
      if (error instanceof SecretRefused) return null
      throw error
    }
  }

  /**
   * The page of the cabinet that the link opens, in a language of the website. The dots of the token are written `~` in the address: the website's proxy
   * leaves alone an address with a dot, as a file, and then would not send a visitor who is not signed in back to it after the sign-in.
   */
  urlOf(token: string, language: string): string {
    return `${this.siteUrl}/${language}/app/invitations/${encodeURIComponent(token).replaceAll('.', '~')}`
  }
}
