'use client'

import type { AdminReaderList, ReaderBot, ReaderCleanup, ReaderLanguageCode, ReaderLink } from '@quaerentor/contracts'
import type { JSX } from 'react'
import { ReaderCleanupCard } from './reader-cleanup-card'
import { ReaderLinksCard } from './reader-links-card'
import { ReadersList, type ReadersListRights } from './readers-list'

/**
 * The page of the readers of a bot in the admin area (task 27.3): the invitation links to make, copy and cancel, the clean-up of the stopped and the
 * removed, and the list of the readers with what an admin does with each.
 */
export function ReadersPanel({
  first,
  links,
  bots,
  adminLanguage,
  cleanup,
  rights,
  timeZone,
  accountId
}: {
  first: AdminReaderList
  links: readonly ReaderLink[]
  /** The admin's own bots; none where the admin may only read */
  bots: readonly ReaderBot[]
  adminLanguage: ReaderLanguageCode
  cleanup: ReaderCleanup
  rights: ReadersListRights
  timeZone: string
  /** The page of one account asked to see only their reader */
  accountId?: string
}): JSX.Element {
  return (
    <div className="grid gap-6">
      <ReaderLinksCard
        links={links}
        bots={bots}
        adminLanguage={adminLanguage}
        rights={{ manage: rights.manage }}
        timeZone={timeZone}
      />
      <ReaderCleanupCard cleanup={cleanup} canManage={rights.manage} />
      <ReadersList
        first={first}
        bots={bots}
        adminLanguage={adminLanguage}
        rights={rights}
        timeZone={timeZone}
        {...(accountId !== undefined && { accountId })}
      />
    </div>
  )
}
