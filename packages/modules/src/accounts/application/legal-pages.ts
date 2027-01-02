import { randomUUID } from 'node:crypto'
import {
  ACCEPTED_LEGAL_DOCUMENTS,
  type AcceptedLegal,
  type AcceptedLegalDocument,
  type LegalAcceptance,
  type LegalDocument,
  type LegalNotice,
  type LegalOwner,
  type LegalPageVersion
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { LegalVersionBook } from './legal-versions.js'

/** The token of `LegalPages` among the providers. */
export const LEGAL_PAGES = Symbol('LegalPages')

/** The token of the operator's details among the providers: the deployment's, or none. */
export const LEGAL_OPERATOR = Symbol('LegalOperator')

/** The token of the address of support among the providers: the deployment's own or the contact of the legal pages, or none (task 18.8). */
export const SUPPORT_ADDRESS = Symbol('SupportAddress')

/**
 * The address of support: the setting of its own where the deployment has one, else the contact of the legal pages, else none. The API and the
 * runners both choose it here, so that no place names the contact of the legal pages where it means support.
 */
export function supportAddressOf(support: string, legalContact: string): string | null {
  const own = support.trim()
  const contact = legalContact.trim()
  if (own !== '') return own
  return contact === '' ? null : contact
}

/** An acceptance as the store keeps it. */
export interface NewAcceptance {
  readonly id: string
  /** In lower case. */
  readonly email: string
  readonly userId: string | null
  readonly document: AcceptedLegalDocument
  readonly version: string
  readonly acceptedAt: Date
}

/** The columns of an acceptance that a user's export and their page in the admin area read. */
export const ACCEPTED_LEGAL_COLUMNS = { document: true, version: true, acceptedAt: true } as const

/** What the acceptances of a user read from the store say, as the contract has them: the rows of a page that is no longer known are left out. */
export const acceptedLegalOf = (
  rows: readonly { readonly document: string; readonly version: string; readonly acceptedAt: Date }[]
): AcceptedLegal[] =>
  rows.flatMap(({ document, version, acceptedAt }) => {
    const known = ACCEPTED_LEGAL_DOCUMENTS.find((page) => page === document)
    return known === undefined ? [] : [{ document: known, version, acceptedAt: acceptedAt.toISOString() }]
  })

/** Where the acceptances are kept. */
export interface LegalAcceptanceRepository {
  add(rows: readonly NewAcceptance[]): Promise<void>
  /** The versions a user accepted, the latest of each page. */
  versionsOf(userId: string): Promise<ReadonlyMap<string, string>>
  /** Deletes the acceptances of an email that no user took since `before`. */
  prune(before: Date): Promise<void>
}

/** How long the acceptance of a sign-up that no one signed in to is kept. */
export const UNCLAIMED_DAYS = 30
const DAY_MS = 86_400_000

/** The moment before which an acceptance that no user took is deleted, when it is `now`. */
export function unclaimedBefore(now: Date): Date {
  return new Date(now.getTime() - UNCLAIMED_DAYS * DAY_MS)
}

/** The person who accepts: a signed-in user. */
export interface Acceptor {
  readonly id: string
  readonly email: string | null
}

/** The owner's details were not set: nothing can be accepted. */
export class LegalNotPublished extends Error {
  constructor() {
    super('The terms of use and the privacy policy are not published: the owner is not named')
    this.name = 'LegalNotPublished'
  }
}

/** Trims the operator's details; none unless the name and the email are given. The postal address is optional: none when it is empty. */
export function ownerOf(name: string, email: string, address: string): LegalOwner | null {
  const operator = { name: name.trim(), email: email.trim(), address: address.trim() }
  if (operator.name === '' || operator.email === '') return null
  return { name: operator.name, address: operator.address === '' ? null : operator.address, email: operator.email }
}

/**
 * The legal pages (tasks 14.5 and 14.11): who answers for the service, the versions in force (the newest of each page whose time has come),
 * and which version each person accepted. While the deployment names no owner the pages are not published, nobody new signs up, and nobody
 * is asked to accept. A new version in force asks every user to accept it again at their next visit.
 */
export class LegalPages {
  constructor(
    private readonly owner: LegalOwner | null,
    private readonly acceptances: LegalAcceptanceRepository,
    private readonly versions: LegalVersionBook,
    private readonly clock: Clock,
    private readonly support: string | null
  ) {}

  get published(): boolean {
    return this.owner !== null
  }

  async notice(): Promise<LegalNotice> {
    return { owner: this.owner, support: this.support, versions: await this.versions.inForce() }
  }

  /** The version in force of a page, with its text when an admin published it. */
  page(document: LegalDocument): Promise<LegalPageVersion> {
    return this.versions.page(document)
  }

  /** Keeps what a person accepted at the sign-up, under their email until their first sign-in gives it a user. */
  async recordSignUp(email: string): Promise<void> {
    const at = this.clock.now()
    await this.acceptances.prune(unclaimedBefore(at))
    await this.acceptances.add(rowsOf(email, null, at, await this.versions.inForce()))
  }

  async acceptanceOf(user: Acceptor): Promise<LegalAcceptance> {
    const [accepted, versions] = await Promise.all([this.acceptances.versionsOf(user.id), this.versions.inForce()])
    return {
      accepted: ACCEPTED_LEGAL_DOCUMENTS.every((document) => accepted.get(document) === versions[document]),
      published: this.published,
      versions
    }
  }

  /**
   * The user accepts the versions in force, as the page showed them; throws a `LegalNotPublished`. Only a page whose version in force is not the one
   * the user accepted gets a record, so that a new privacy policy is accepted alone and the terms the user accepted are not recorded again (I-232).
   */
  async accept(user: Acceptor): Promise<LegalAcceptance> {
    if (!this.published) throw new LegalNotPublished()
    const [accepted, versions] = await Promise.all([this.acceptances.versionsOf(user.id), this.versions.inForce()])
    const due = rowsOf(user.email ?? '', user.id, this.clock.now(), versions).filter(
      ({ document, version }) => accepted.get(document) !== version
    )
    if (due.length > 0) await this.acceptances.add(due)
    return this.acceptanceOf(user)
  }
}

function rowsOf(
  email: string,
  userId: string | null,
  acceptedAt: Date,
  versions: Readonly<Record<LegalDocument, string>>
): NewAcceptance[] {
  return ACCEPTED_LEGAL_DOCUMENTS.map((document) => ({
    id: randomUUID(),
    email: email.toLowerCase(),
    userId,
    document,
    version: versions[document],
    acceptedAt
  }))
}
