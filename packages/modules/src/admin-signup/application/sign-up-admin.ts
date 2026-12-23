import {
  ADMIN_WAITING_PAGE_SIZE,
  type AdmissionFailure,
  type AdmissionPreview,
  type AdmissionResult,
  type SignUpSettings,
  type SignUpSwitches,
  type WaitingList,
  type WaitlistGroup
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { Sessions, SignUpGate } from '../../accounts/index.js'
import type { SignUpAdminStore, WaitingRecord, WaitlistGroupRecord } from './sign-up-admin-store.js'

/** The token of `SignUpAdmin` among the providers. */
export const SIGN_UP_ADMIN = Symbol('SignUpAdmin')

/** What a change of the waiting list refuses: the person does not wait (any more), or is not there. */
export const SIGN_UP_REFUSAL = { NotWaiting: 'not-waiting' } as const
export type SignUpRefusal = (typeof SIGN_UP_REFUSAL)[keyof typeof SIGN_UP_REFUSAL]

/** How many of the groups let in by a number the admin area shows, the newest first. */
export const ADMIN_GROUPS_SHOWN = 50

/** A number that was let in: what the admin sees, and what the audit log keeps of each person. */
export interface Admission {
  readonly result: AdmissionResult
  /** The group that was kept, none when nobody was let in. */
  readonly groupId: string | null
  readonly admittedIds: readonly string[]
}

const personOf = ({ id, email, name, createdAt }: WaitingRecord): WaitingList['people'][number] => ({
  id,
  email,
  name,
  waitingSince: createdAt.toISOString()
})

const groupOf = ({ admittedAt, ...rest }: WaitlistGroupRecord): WaitlistGroup => ({
  ...rest,
  admittedAt: admittedAt.toISOString()
})

/**
 * The sign-up in the admin area (task 13.9): the switches and the people who wait, through the sign-up's gate (12.16) that decides who is
 * admitted at their first sign-in. Each route that calls it is guarded by its permission: `signup.manage` for the switches and the
 * removal, `waitlist.approve` for an approval.
 */
export class SignUpAdmin {
  constructor(
    private readonly gate: Pick<SignUpGate, 'switches' | 'setSwitches' | 'approve'>,
    private readonly store: SignUpAdminStore,
    private readonly sessions: Pick<Sessions, 'endAll'>,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  async settings(): Promise<SignUpSettings> {
    const [switches, activeAccounts, waiting] = await Promise.all([
      this.gate.switches(),
      this.store.activeAccounts(),
      this.store.waitingCount()
    ])
    return { switches, activeAccounts, waiting }
  }

  /** Sets the three switches at once; the contract's schema has refused a cap that is not a whole number of 0 or more. */
  async set(switches: SignUpSwitches): Promise<SignUpSettings> {
    await this.gate.setSwitches(switches)
    return this.settings()
  }

  async waiting(): Promise<WaitingList> {
    const [people, total] = await Promise.all([this.store.waiting(ADMIN_WAITING_PAGE_SIZE), this.store.waitingCount()])
    return { people: people.map(personOf), total }
  }

  /** Lets a person in, past the cap too, and tells them; refused for one who does not wait. */
  async approve(userId: string): Promise<WaitingList | SignUpRefusal> {
    return (await this.gate.approve(userId)) ? this.waiting() : SIGN_UP_REFUSAL.NotWaiting
  }

  /**
   * What a number would let in, before anything happens (task 13.16): the longest-waiting first, with their emails confirmed; a number above
   * them lets in all of them. The people whose email is not confirmed are counted and passed over.
   */
  async preview(count: number): Promise<AdmissionPreview> {
    const [confirmed, total] = await Promise.all([this.store.confirmedWaitingCount(), this.store.waitingCount()])
    const letIn = Math.min(count, confirmed)
    const people = await this.store.nextConfirmedWaiting(Math.min(letIn, ADMIN_WAITING_PAGE_SIZE))
    return {
      requested: count,
      letIn,
      everyone: count > confirmed,
      passedOver: total - confirmed,
      people: people.map(personOf)
    }
  }

  /**
   * Lets in the next people of the waiting list by a number (task 13.16), each as the approval of one is: past the cap, told by email through the
   * gate, and noted for the audit log by the caller. A person whose approval fails stays on the list and is named, and the others are let in; one
   * whom another admin let in between is not counted twice. The group is kept with those this call let in.
   */
  async admit(count: number): Promise<Admission> {
    const chosen = await this.store.nextConfirmedWaiting(count)
    const admittedIds: string[] = []
    const failed: AdmissionFailure[] = []
    let taken = 0
    for (const person of chosen) {
      try {
        if (await this.gate.approve(person.id)) admittedIds.push(person.id)
        else taken += 1
      } catch {
        // The approval is made before the person is told: one who is not waiting any more was let in, and only their email failed
        if (await this.store.isWaiting(person.id)) failed.push({ id: person.id, email: person.email })
        else admittedIds.push(person.id)
      }
    }
    const groupId = admittedIds.length > 0 ? this.newId() : null
    if (groupId !== null) {
      // The people are in already: a group that cannot be kept must not stop the answer, and with it the entries of the audit log
      await this.store
        .recordGroup({ id: groupId, at: this.clock.now(), requested: count, members: admittedIds })
        .catch(() => undefined)
    }
    const [waiting, groups] = await Promise.all([this.waiting(), this.groups()])
    return {
      result: { admitted: admittedIds.length, failed, taken, waiting, groups: groups.groups },
      groupId,
      admittedIds
    }
  }

  /** The groups let in by a number, the newest first. */
  async groups(): Promise<{ groups: WaitlistGroup[] }> {
    return { groups: (await this.store.groups(ADMIN_GROUPS_SHOWN)).map(groupOf) }
  }

  /**
   * Removes a person at their request: their sessions end, and then the service's record of them is deleted. The identity provider keeps its
   * user (the service holds no key to delete it), so signing in again makes a new account, which waits or opens by the switches of that day.
   */
  async remove(userId: string): Promise<WaitingList | SignUpRefusal> {
    if (!(await this.store.isRemovable(userId))) return SIGN_UP_REFUSAL.NotWaiting
    await this.sessions.endAll(userId)
    return (await this.store.removeWaiting(userId)) ? this.waiting() : SIGN_UP_REFUSAL.NotWaiting
  }
}
