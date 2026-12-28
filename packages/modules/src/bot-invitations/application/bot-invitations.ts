import {
  type HandoverKeeps,
  VERSION_AUTHOR,
  botInvitationEmailQueue,
  botInvitationJobId,
  emailSendOptions,
  INVITATION_DAYS,
  INVITATIONS_PER_DAY
} from '@quaerentor/contracts'
import {
  type Clock,
  type JobQueue,
  type Logger,
  NOTIFICATION_KIND,
  type Notice,
  type Notifier
} from '@quaerentor/kernel'
import { USER_ACCESS } from '../../accounts/index.js'
import { BOT_ACCESS, type BotAccess, type BotHolding, type GuestAccess } from '../../bot-access/index.js'
import type { BotGuests } from '../../bots/index.js'
import { type BotHandover, HANDOVER_REFUSAL } from './bot-handover.js'
import type { UserLimits } from '../../plans/index.js'
import type { InvitationLinks } from './invitation-links.js'
import {
  ACCEPTED,
  type GuestRow,
  type InvitationAccess,
  type InvitationStore,
  type InvitationView,
  type InvitedAccount,
  REPLACED,
  type SharedBotRow,
  type StoredInvitation
} from './invitation-store.js'
import { maskEmail } from './mask-email.js'

export const BOT_INVITATIONS = Symbol('BotInvitations')

const DAY_MS = 86_400_000

/** When an invitation ends for the owner: its days from the day it was made, whatever happens to the clock of the person's. */
const ownerEnd = ({ createdAt }: Pick<StoredInvitation, 'createdAt'>): Date =>
  new Date(createdAt.getTime() + INVITATION_DAYS * DAY_MS)

/** The invitation as the owner sees it: it ends when its days are up. */
const ownerView = (invitation: StoredInvitation): StoredInvitation => ({
  ...invitation,
  expiresAt: ownerEnd(invitation),
  pausedAt: null
})

/** How long an invitation whose person waits on the waiting list is kept at most: then it ends all the same, and the address is erased. */
export const INVITATION_HELD_DAYS = 90

/** Why an invitation was not made. */
export const INVITE_REFUSAL = {
  OwnAddress: 'own-address',
  Limit: 'limit',
  NoRoom: 'no-room',
  /** The bot is not the inviter's any more (it was handed over meanwhile): as for a bot that is not theirs, there is none. */
  NotOwner: 'not-owner'
} as const
export type InviteRefusal = (typeof INVITE_REFUSAL)[keyof typeof INVITE_REFUSAL]

/** Why an invitation is not accepted: the bot has no room for another guest (it stays, and nothing is told to the owner, who must not learn that the address has an account). */
export const ACCEPT_REFUSAL = { NoRoom: 'no-room' } as const

/** Why the offer of a bot is not accepted (task 22.6): a run, a resend or a clearing of it works, or it does not fit the new owner's plan, with what does not. */
export type HandoverRefusal =
  | { readonly refused: typeof HANDOVER_REFUSAL.Busy }
  | { readonly refused: typeof HANDOVER_REFUSAL.DoesNotFit; readonly limits: readonly string[] }

/** Why an invitation is not opened for a user: it does not exist for them (the same answer for each reason), or it is for another account. */
export const OPENING = { NotFound: 'not-found', OtherAccount: 'other-account' } as const

export type Opening =
  | { readonly kind: typeof OPENING.NotFound }
  | { readonly kind: typeof OPENING.OtherAccount; readonly address: string }
  | { readonly kind: 'opened'; readonly invitation: InvitationView }

/** What a guest of a bot is called to its owner: the name, else the address masked. */
const labelOf = ({ name, email }: { readonly name: string | null; readonly email: string | null }): string =>
  name !== null && name.trim() !== '' ? name : email === null ? '?' : maskEmail(email)

/** What an owner is called in an invitation: the name, else the address masked. */
export const ownerLabelOf = (view: Pick<InvitationView, 'ownerName' | 'ownerEmail'>): string =>
  labelOf({ name: view.ownerName, email: view.ownerEmail })

/**
 * The invitations of a person to a bot (task 22.3). The owner gives an address and an access; the answer is the same for an address with an account
 * and one without, in what it says, in its status and in the work it does, since all that depends on the address is done by the job that follows. Only
 * the confirmed account with that address accepts, however the link was got; the link is made again from the invitation's id, and nothing readable of
 * it is stored. An invitation ends by an answer, by the owner, or after fourteen days, and its address is erased with it.
 */
export class BotInvitations {
  constructor(
    private readonly store: InvitationStore,
    private readonly guests: Pick<BotGuests, 'end'>,
    /** The owner's plan says how many people a bot may be shared with. */
    private readonly limits: Pick<UserLimits, 'limitsOf'>,
    private readonly links: InvitationLinks,
    private readonly notifier: Notifier,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    /** Whether the service sends emails at all (it sends none before 16.7). */
    private readonly emailsGoOut: () => boolean,
    private readonly newId: () => string,
    private readonly log: Logger,
    /** What the accepting of the offer of a bot does (task 22.6). */
    private readonly handover: Pick<BotHandover, 'accept'>
  ) {}

  /** Whether the service sends emails at all: the same for every address. */
  emailGoesOut(): boolean {
    return this.emailsGoOut()
  }

  /** Invites an address to a bot: a second invitation to the address takes the place of the first, and its link stops working. */
  invite(
    owner: Pick<BotHolding, 'id'>,
    botId: string,
    { email, access }: { readonly email: string; readonly access: GuestAccess }
  ): Promise<InviteRefusal | StoredInvitation> {
    return this.offer(owner, botId, email, access, null)
  }

  /**
   * Offers the bot itself to an address (task 22.6): an invitation whose access is `owner`, with what the owner stays as. It is made, answered and ended as an
   * invitation is: the same answer for an address with an account and one without, fourteen days, taken back at any time. It takes no room of the guests, and
   * a new offer takes the place of the one that waits, whatever its address.
   */
  handOver(
    owner: Pick<BotHolding, 'id'>,
    botId: string,
    { email, keeps }: { readonly email: string; readonly keeps: HandoverKeeps }
  ): Promise<InviteRefusal | StoredInvitation> {
    return this.offer(owner, botId, email, BOT_ACCESS.Owner, keeps)
  }

  private async offer(
    owner: Pick<BotHolding, 'id'>,
    botId: string,
    email: string,
    access: InvitationAccess,
    keeps: HandoverKeeps | null
  ): Promise<InviteRefusal | StoredInvitation> {
    const address = email.trim().toLowerCase()
    const now = this.clock.now()
    if ((await this.store.account(owner.id))?.email?.toLowerCase() === address) return INVITE_REFUSAL.OwnAddress
    const invitation: StoredInvitation = {
      id: this.newId(),
      botId,
      invitedBy: owner.id,
      email: address,
      access,
      keeps,
      createdAt: now,
      expiresAt: new Date(now.getTime() + INVITATION_DAYS * DAY_MS),
      pausedAt: null
    }
    // The guests and the invitations that wait count together, whatever the address: the answer says nothing of whether it has an account
    const { guestsPerBot } = await this.limits.limitsOf(owner.id)
    const made = await this.store.replace(
      invitation,
      this.newId(),
      new Date(now.getTime() - DAY_MS),
      INVITATIONS_PER_DAY,
      {
        people: guestsPerBot,
        seenAfter: new Date(now.getTime() - INVITATION_DAYS * DAY_MS)
      }
    )
    if (made === REPLACED.NoRoom) return INVITE_REFUSAL.NoRoom
    if (made === REPLACED.DayUsed) return INVITE_REFUSAL.Limit
    if (made === REPLACED.NotOwner) return INVITE_REFUSAL.NotOwner
    // One job for every address: what depends on whether it has an account (the notification, the email's language) is done there, so that nothing of it shows
    await this.queue.send(
      botInvitationEmailQueue,
      { invitationId: invitation.id, email: this.emailsGoOut() },
      emailSendOptions(botInvitationJobId(invitation.id))
    )
    return invitation
  }

  /**
   * The invitations of a bot, as its owner sees them: they end when their days from the day they were made have passed, whatever the person's wait on the
   * waiting list does to the clock, so that the owner learns nothing of whether an address has an account.
   */
  async ofBot(botId: string): Promise<readonly StoredInvitation[]> {
    const now = this.clock.now()
    return (await this.store.ofBot(botId, now)).filter((invitation) => this.ownerSees(invitation, now)).map(ownerView)
  }

  private ownerSees(invitation: StoredInvitation, now: Date): boolean {
    return ownerEnd(invitation).getTime() > now.getTime()
  }

  /** The link of an invitation of the bot that waits, made again, in the owner's language; null when there is none. */
  async linkOf(botId: string, invitationId: string, language: string): Promise<string | null> {
    const invitation = await this.store.find(invitationId)
    return invitation === null || invitation.botId !== botId || !this.ownerSees(invitation, this.clock.now())
      ? null
      : this.links.urlOf(this.links.tokenOf(invitation.id), language)
  }

  /** The link of an invitation just made. */
  linkOfNew(invitation: StoredInvitation, language: string): string {
    return this.links.urlOf(this.links.tokenOf(invitation.id), language)
  }

  /** Takes an invitation of the bot back; false when there is none. */
  async withdraw(botId: string, invitationId: string): Promise<boolean> {
    const invitation = await this.store.find(invitationId)
    if (invitation === null || invitation.botId !== botId || !this.ownerSees(invitation, this.clock.now())) return false
    return this.store.remove(invitationId, botId)
  }

  /**
   * What a person is to a bot, for the cabinet: the owner's name, the guests (the owner alone is told how many), and who saved the newest version, by a
   * name or a masked address and never the address. None for a bot that is gone.
   */
  async standingOf(
    userId: string,
    botId: string,
    access: BotAccess
  ): Promise<{
    readonly access: BotAccess
    readonly ownerName: string
    readonly guests: number
    readonly lastSaved: {
      readonly by: 'user' | 'admin' | 'service' | 'unknown'
      readonly label: string | null
      readonly mine: boolean
      readonly version: number
      readonly at: Date
    } | null
  } | null> {
    const row = await this.store.sharingOf(botId)
    if (row === null) return null
    const saved = row.lastSaved
    return {
      access,
      ownerName: labelOf({ name: row.ownerName, email: row.ownerEmail }),
      guests: access === BOT_ACCESS.Owner ? row.guests : 0,
      lastSaved:
        saved === null
          ? null
          : {
              by:
                saved.author === VERSION_AUTHOR.Admin
                  ? 'admin'
                  : saved.author === VERSION_AUTHOR.Service
                    ? 'service'
                    : saved.userId === null
                      ? 'unknown'
                      : 'user',
              label: saved.userId === null ? null : labelOf(saved),
              mine: saved.userId === userId,
              version: saved.version,
              at: saved.at
            }
    }
  }

  /** The bots shared with a user, with their owners, and how many guests each of the user's own bots has. */
  async sharingOfUser(userId: string): Promise<{
    readonly shared: readonly (SharedBotRow & { readonly ownerLabel: string })[]
    readonly counts: ReadonlyMap<string, number>
  }> {
    const [shared, counts] = await Promise.all([this.store.sharedWith(userId), this.store.guestCounts(userId)])
    return {
      shared: shared.map((bot) => ({ ...bot, ownerLabel: labelOf({ name: bot.ownerName, email: bot.ownerEmail }) })),
      counts
    }
  }

  async guestsOf(botId: string): Promise<readonly (GuestRow & { readonly label: string })[]> {
    return (await this.store.guests(botId)).map((guest) => ({ ...guest, label: labelOf(guest) }))
  }

  /** Changes the access of a guest, and tells them; false when the user is no guest of the bot. */
  async changeAccess(botId: string, userId: string, access: GuestAccess): Promise<boolean> {
    const guest = await this.store.guest(botId, userId)
    if (guest === null) return false
    if (guest.access === access) return true
    if (!(await this.store.setGuestAccess(botId, userId, access, this.clock.now()))) return false
    await this.tellGuest(botId, userId, access)
    return true
  }

  /** Ends the access of a guest, and tells them; false when the user is no guest of the bot. */
  async remove(botId: string, userId: string): Promise<boolean> {
    if (!(await this.guests.end(botId, userId))) return false
    await this.tellGuest(botId, userId, 'ended')
    return true
  }

  /** A guest leaves a bot, and its owner is told; false when the user is no guest of it. */
  async leave(botId: string, userId: string): Promise<boolean> {
    const guest = await this.store.guest(botId, userId)
    if (guest === null || !(await this.guests.end(botId, userId))) return false
    const names = await this.store.botNames(botId)
    if (names !== null) {
      await this.notifier.tell(names.ownerId, {
        kind: NOTIFICATION_KIND.BotAccessChanged,
        params: { botId, botName: names.botName, change: 'left', who: labelOf(guest) },
        key: `access-${botId}-${userId}-left-${String(this.clock.now().getTime())}`
      })
    }
    return true
  }

  /** The invitations that wait for the user: for the confirmed address of their account, and not of an owner they refused. */
  async mine(userId: string): Promise<readonly InvitationView[]> {
    const account = await this.store.account(userId)
    if (account?.email == null || !account.emailConfirmed || account.access !== USER_ACCESS.Active) return []
    const now = this.clock.now()
    const found = await this.store.forEmail(account.email.toLowerCase(), userId, now)
    return Promise.all(found.map((invitation) => this.running(invitation, now)))
  }

  /** What a link opens for the signed-in user. */
  async open(userId: string, token: string): Promise<Opening> {
    const id = this.links.read(token)
    const invitation = id === null ? null : await this.store.find(id)
    if (invitation === null || invitation.botClosed || !this.waits(invitation)) return { kind: OPENING.NotFound }
    const account = await this.store.account(userId)
    if (account === null) return { kind: OPENING.NotFound }
    if (!this.isFor(invitation, account)) return { kind: OPENING.OtherAccount, address: maskEmail(invitation.email) }
    if (await this.store.refusesOwner(userId, invitation.invitedBy)) return { kind: OPENING.NotFound }
    return { kind: 'opened', invitation: await this.running(invitation, this.clock.now()) }
  }

  /**
   * Accepts an invitation: the access is the user's, and the owner is told. Null for anyone but the confirmed account with the address; the refusal for a bot
   * that has as many guests as its owner's plan allows now (it is told to the person, and not to the owner).
   */
  async accept(
    userId: string,
    invitationId: string
  ): Promise<{ botId: string; access: InvitationAccess } | typeof ACCEPT_REFUSAL.NoRoom | HandoverRefusal | null> {
    const answering = await this.forAnswer(userId, invitationId)
    if (answering === null) return null
    const { invitation, account } = answering
    if (invitation.access === BOT_ACCESS.Owner) return this.acceptBot(invitation, account)
    const { guestsPerBot } = await this.limits.limitsOf(invitation.invitedBy)
    const accepted = await this.store.accept(
      { ...invitation, access: invitation.access },
      userId,
      this.clock.now(),
      guestsPerBot
    )
    if (accepted === ACCEPTED.NoRoom) return ACCEPT_REFUSAL.NoRoom
    if (accepted !== ACCEPTED.Accepted) return null
    await this.tellOwner(invitation, account, 'accepted')
    return { botId: invitation.botId, access: invitation.access }
  }

  // The offer of the bot itself: it is the account's now, or the person is told why it is not, and the offer waits (the owner is told nothing of a refusal)
  private async acceptBot(
    invitation: InvitationView,
    account: InvitedAccount
  ): Promise<{ botId: string; access: InvitationAccess } | HandoverRefusal | null> {
    const handed = await this.handover.accept(invitation, account.id, { newOwner: labelOf(account) })
    if (handed.kind === 'ended') return null
    if (handed.kind === 'done') return { botId: handed.botId, access: BOT_ACCESS.Owner }
    return handed.kind === HANDOVER_REFUSAL.Busy
      ? { refused: HANDOVER_REFUSAL.Busy }
      : { refused: HANDOVER_REFUSAL.DoesNotFit, limits: handed.limits }
  }

  /** Declines an invitation, and may refuse the owner's invitations from now on; the owner is told that it was declined, and nothing more. */
  async decline(userId: string, invitationId: string, refuseOwner: boolean): Promise<boolean> {
    const answering = await this.forAnswer(userId, invitationId)
    if (answering === null || !(await this.store.remove(answering.invitation.id))) return false
    const { invitation, account } = answering
    if (refuseOwner) await this.store.refuseOwner(userId, invitation.invitedBy, this.clock.now())
    // After the owner's days the invitation is gone for them, so a late word that it was declined would show that the address has an account
    if (this.ownerSees(invitation, this.clock.now())) await this.tellOwner(invitation, account, 'declined')
    return true
  }

  // The invitation that the user may answer: theirs by the confirmed address, still waiting, of an open bot, and not of an owner they refused
  private async forAnswer(
    userId: string,
    invitationId: string
  ): Promise<{ invitation: InvitationView; account: InvitedAccount } | null> {
    const invitation = await this.store.find(invitationId)
    if (invitation === null || invitation.botClosed || !this.waits(invitation)) return null
    const account = await this.store.account(userId)
    if (account === null || !this.isFor(invitation, account) || invitation.invitedBy === userId) return null
    if (await this.store.refusesOwner(userId, invitation.invitedBy)) return null
    return { invitation: await this.running(invitation, this.clock.now()), account }
  }

  // Whether the account is the one the invitation is for: active, with the confirmed address that the owner typed
  private isFor(
    invitation: StoredInvitation,
    account: { readonly email: string | null; readonly emailConfirmed: boolean; readonly access: string }
  ): boolean {
    return (
      account.access === USER_ACCESS.Active &&
      account.emailConfirmed &&
      account.email?.toLowerCase() === invitation.email
    )
  }

  // An invitation has not ended: its clock is held, or its time has not come
  private waits(invitation: StoredInvitation): boolean {
    return invitation.pausedAt !== null || invitation.expiresAt.getTime() > this.clock.now().getTime()
  }

  // The invitation of an account that is let in: its clock runs again, and the time it was held is not counted
  private async running<Held extends StoredInvitation>(invitation: Held, now: Date): Promise<Held> {
    if (invitation.pausedAt === null) return invitation
    const expiresAt = new Date(invitation.expiresAt.getTime() + (now.getTime() - invitation.pausedAt.getTime()))
    await this.store.resume(invitation.id, expiresAt)
    return { ...invitation, expiresAt, pausedAt: null }
  }

  private async tellGuest(botId: string, userId: string, change: GuestAccess | 'ended'): Promise<void> {
    const names = await this.store.botNames(botId)
    if (names === null) return
    await this.told(userId, {
      kind: NOTIFICATION_KIND.BotAccessChanged,
      params: { botId, botName: names.botName, change },
      key: `access-${botId}-${userId}-${change}-${String(this.clock.now().getTime())}`
    })
  }

  private async tellOwner(
    invitation: InvitationView,
    account: InvitedAccount,
    answer: 'accepted' | 'declined'
  ): Promise<void> {
    await this.told(invitation.invitedBy, {
      kind: NOTIFICATION_KIND.BotInvitationAnswered,
      params: {
        botId: invitation.botId,
        botName: invitation.botName,
        answer,
        who: labelOf(account),
        access: invitation.access
      },
      key: `invitation-answer-${invitation.id}`
    })
  }

  // A notification that fails does not undo the answer: the notifier logs it
  private async told(userId: string, notice: Notice): Promise<void> {
    try {
      await this.notifier.tell(userId, notice)
    } catch (error) {
      this.log.error({ error, kind: notice.kind }, 'a notification of sharing was not told')
    }
  }
}
