import { type BotInvitationJob, OTHER_EMAIL_KIND } from '@quaerentor/contracts'
import { describeError, type EmailSender, type Logger, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import {
  type EmailCounts,
  type EmailLog,
  type EmailSwitches,
  emailLanguageOf,
  SERVICE_NAME,
  titleOf
} from '../../notifications/index.js'
import { BOT_ACCESS } from '../../bot-access/index.js'
import { INVITATION_WORDS } from './invitation-words.js'
import { ownerLabelOf } from './bot-invitations.js'
import type { InvitationLinks } from './invitation-links.js'
import type { InvitationStore } from './invitation-store.js'

export const INVITATION_MAILS = Symbol('InvitationMails')

/** The name an email of an invitation is logged under. */
export const INVITATION_EMAIL_TEMPLATE = OTHER_EMAIL_KIND.BotInvitation

/**
 * A name that a person typed, as the email may carry it: on one line, and with no address of a page in it, which a mail program would turn into a link from the
 * service's own domain, to a stranger.
 */
const plainName = (name: string): string =>
  name
    .replace(/\s+/g, ' ')
    .replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*/gi, '…')
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?/gi, '…')
    .trim()

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => `&#${String(char.codePointAt(0))};`)

/**
 * What follows an invitation, for the address it is for, in a job apart from the owner's request (task 22.3): the notification of the person who has an
 * account with that address, and the email. The request that made the invitation is the same for every address; everything that tells an address with an
 * account from one without is done here. The email goes (it is the invitation itself, and no setting of a person's notifications stops it; only an admin's switch of the emails to one person does), to the address, in the
 * language of the account, or of the owner for an address that has none; a person who refused the owner's invitations is told nothing and sent nothing.
 */
export class InvitationMails {
  constructor(
    private readonly store: InvitationStore,
    private readonly links: InvitationLinks,
    private readonly notifier: Notifier,
    private readonly sender: EmailSender,
    private readonly log: EmailLog,
    private readonly switches: Pick<EmailSwitches, 'allows'>,
    private readonly counts: Pick<EmailCounts, 'sent'>,
    private readonly logger: Logger
  ) {}

  /** A passing failure of the sender is for the queue to try again (`PassingFailure`); the notification told once is not told twice. */
  async send({ invitationId, email }: BotInvitationJob): Promise<void> {
    const invitation = await this.store.find(invitationId)
    // An invitation that has ended, or one of a bot that is gone, is not announced
    if (invitation === null || invitation.botClosed) return
    const account = await this.store.accountOfEmail(invitation.email)
    if (account !== null && (await this.store.refusesOwner(account.id, invitation.invitedBy))) return
    const owner = plainName(ownerLabelOf(invitation))
    // Only a confirmed address is the account's: the notification is for the person who proved it
    if (account !== null && account.emailConfirmed) {
      await this.notifier.tell(account.id, {
        kind: NOTIFICATION_KIND.BotInvitation,
        params: { botName: invitation.botName, owner, access: invitation.access, invitationId },
        key: `invitation-${invitationId}`
      })
    }
    // The admins' switch of the emails to one person: an invitation has its notification and its link to copy, and no email when the switch is off
    if (!email || !this.sender.delivers || !(await this.switches.allows(INVITATION_EMAIL_TEMPLATE))) {
      this.logger.info(
        { template: INVITATION_EMAIL_TEMPLATE },
        'an invitation was not emailed: the service sends no emails'
      )
      return
    }
    const language = emailLanguageOf(account?.language ?? invitation.ownerLanguage)
    const words = INVITATION_WORDS[language]
    const handover = invitation.access === BOT_ACCESS.Owner
    const title = handover ? words.handsTitle : titleOf(NOTIFICATION_KIND.BotInvitation, language)
    const url = this.links.urlOf(this.links.tokenOf(invitationId), language)
    const colon = language === 'fr' ? '\u202f:' : ':'
    const lines = [
      { text: title, strong: true },
      {
        text: handover
          ? words.hands(owner, plainName(invitation.botName))
          : words.invites(owner, plainName(invitation.botName), invitation.access)
      },
      ...(handover ? [{ text: words.handsKeeps }] : []),
      { text: words.days },
      { text: words.account },
      { text: words.ignore }
    ]
    const { messageId } = await this.sender.send({
      to: invitation.email,
      subject: `${SERVICE_NAME}${colon} ${title}`,
      text: [...lines.map(({ text }) => text), '', `${words.open}${colon} ${url}`].join('\n'),
      html: [
        ...lines.map(({ text, strong }) =>
          strong === true ? `<p><strong>${escapeHtml(text)}</strong></p>` : `<p>${escapeHtml(text)}</p>`
        ),
        `<p><a href="${escapeHtml(url)}">${escapeHtml(words.open)}</a></p>`
      ].join('\n')
    })
    try {
      await this.log.record(account?.id ?? null, INVITATION_EMAIL_TEMPLATE, messageId)
    } catch (error) {
      // The email is out: a throw would send it again
      this.logger.error(
        { template: INVITATION_EMAIL_TEMPLATE, error: describeError(error) },
        'an invitation was emailed, and the log of the emails did not take it'
      )
    }
    await this.counts.sent(INVITATION_EMAIL_TEMPLATE)
  }
}
