import type { BotStanding } from '@quaerentor/contracts'
import type { JSX } from 'react'
import { AccessWatch } from './access-watch'
import { StandingNote } from './standing-note'

/** What a page of a bot adds under its title when the bot is another user's (task 22.4): whose it is and what the reader may do, and the watch on the access. */
export function GuestFrame({ botId, standing }: { botId: string; standing: BotStanding }): JSX.Element {
  return (
    <>
      <StandingNote standing={standing} />
      <AccessWatch botId={botId} access={standing.access} />
    </>
  )
}
