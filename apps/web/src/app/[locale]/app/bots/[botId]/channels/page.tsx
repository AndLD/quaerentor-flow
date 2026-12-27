import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { ChannelSteps } from '@/components/bots/channels/channel-steps'
import { Channels } from '@/components/bots/channels/channels'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestChannels } from '@/components/bots/sharing/guest-channels'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { DraftChannelsNote } from '@/components/bots/draft/draft-card'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readBotDraft } from '@/lib/bots/read-draft'
import { isOwner, mayEdit, readStanding } from '@/lib/bots/read-standing'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The channels a bot publishes to, and the Telegram token it publishes with in each. */
export default async function ChannelsPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, standing] = await Promise.all([readBotSetup(botId), readStanding(botId)])
  if (bot === null || standing === null) notFound()
  // Where a bot posts is its owner's: a guest sees the channels and no form (task 22.4)
  if (!isOwner(standing)) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6">
        <EditorTitle bot={bot} editor="channels" />
        <GuestFrame botId={bot.id} standing={standing} />
        <GuestChannels bot={bot} />
      </div>
    )
  }
  const found = mayEdit(standing) ? await readBotDraft(botId) : null
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="channels" />
      <ChannelSteps />
      {found?.draft && <DraftChannelsNote botId={bot.id} />}
      <Channels bot={bot} />
    </div>
  )
}
