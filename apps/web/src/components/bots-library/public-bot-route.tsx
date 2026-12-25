import { CONTENT_ACCESS, type ContentAccessKind } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { HiddenContentNotice } from '@/components/site/hidden-content-notice'
import { readLikeViewer } from '@/lib/bots-library/likes'
import { LIKE_PLACE, THUMB, thumbOf } from '@/lib/bots-library/thumb'
import { LibraryBusyError } from '@/lib/bots-library/library-busy'
import { readPublicBot } from '@/lib/bots-library/read-public-bot'
import { readLegalNotice } from '@/lib/legal/read-legal'
import { LibraryBusy } from './library-busy'
import { LikeControl } from './like-control'
import { botPagePath } from './bot-card'
import { CopyBotAction } from './copy-bot-action'
import { PublicBotView } from './public-bot-view'
import { ReportBotLink } from './report-bot-link'

/** The longest description that the head of the page holds. */
const MAX_META_DESCRIPTION = 160

/** The name and the description of the bot; a page that an admin previews is not indexed. A bot that is not public has none: its page is not found. */
export async function publicBotMetadata(access: ContentAccessKind, botId: string): Promise<Metadata> {
  const page = await readPublicBot(botId).catch((error: unknown) => {
    if (error instanceof LibraryBusyError) return error
    throw error
  })
  // The page that asks the visitor to wait says itself that it is not to be indexed
  if (page === null || page instanceof LibraryBusyError) return {}
  const { name, description } = page.bot
  return {
    title: name,
    ...(description !== '' && { description: description.slice(0, MAX_META_DESCRIPTION) }),
    ...(access === CONTENT_ACCESS.Preview && { robots: { index: false, follow: false } })
  }
}

/** The page of a public bot, for those who may open the bots library: under a notice for an admin who previews it. A bot that is not public is not found. */
export async function PublicBotRoute({
  access,
  botId
}: {
  access: ContentAccessKind
  botId: string
}): Promise<JSX.Element> {
  const page = await readPublicBot(botId).catch((error: unknown) => {
    if (error instanceof LibraryBusyError) return error
    throw error
  })
  if (page instanceof LibraryBusyError) return <LibraryBusy seconds={page.retryAfterSeconds} />
  if (page === null) notFound()
  const thumb = thumbOf(await readLikeViewer([page.bot.id]), page.bot.id)
  const { owner } = await readLegalNotice()
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      {access === CONTENT_ACCESS.Preview && <HiddenContentNotice />}
      <PublicBotView
        bot={page.bot}
        runs={page.runs}
        historyHidden={page.historyHidden}
        likeAction={
          thumb.thumb === THUMB.Count ? undefined : (
            <LikeControl
              botId={page.bot.id}
              name={page.bot.name}
              likes={page.bot.likes}
              {...thumb}
              place={LIKE_PLACE.Page}
              next={botPagePath(page.bot.id)}
            />
          )
        }
        copyAction={<CopyBotAction botId={page.bot.id} />}
        reportAction={<ReportBotLink botId={page.bot.id} contactEmail={owner === null ? null : owner.email} />}
      />
    </div>
  )
}
