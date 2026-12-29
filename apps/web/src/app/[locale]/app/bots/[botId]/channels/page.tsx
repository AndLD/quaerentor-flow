import { API_KEY_PROVIDER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { ChannelSteps } from '@/components/bots/channels/channel-steps'
import { Channels } from '@/components/bots/channels/channels'
import { EditorTitle } from '@/components/bots/editor-title'
import { GiftsCard } from '@/components/bots/sharing/gifts-card'
import { ManagerGivesNote } from '@/components/bots/sharing/manager-gives-note'
import { GuestChannels } from '@/components/bots/sharing/guest-channels'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { DraftChannelsNote } from '@/components/bots/draft/draft-card'
import { hasKeyOf, readBotSetup } from '@/lib/bots/read-bots'
import { readBotDraft } from '@/lib/bots/read-draft'
import { readBotGifts, readBotTelegramBots } from '@/lib/bots/read-gifts'
import { readBotReaders } from '@/lib/bots/read-readers'
import { isOwner, mayManage, readStanding } from '@/lib/bots/read-standing'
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
  // Where a bot posts is its owner's and its manager's: another guest sees the channels and no form (tasks 22.4, I-233)
  if (!mayManage(standing)) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6">
        <EditorTitle bot={bot} editor="channels" />
        <GuestFrame botId={bot.id} standing={standing} />
        <GuestChannels bot={bot} />
      </div>
    )
  }
  const owns = isOwner(standing)
  const [found, gifts, used, readers] = await Promise.all([
    readBotDraft(botId),
    readBotGifts(botId),
    owns ? [] : readBotTelegramBots(botId),
    // Only the owner who holds `readers.manage` is answered; for anyone else this is none and the card is as it was
    readBotReaders(botId, standing)
  ])
  const keyMissing = readers !== null && !(await hasKeyOf(API_KEY_PROVIDER.Gemini, botId))
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="channels" />
      {!owns && <GuestFrame botId={bot.id} standing={standing} />}
      {!owns && <ManagerGivesNote />}
      <ChannelSteps />
      {found?.draft && <DraftChannelsNote botId={bot.id} />}
      <Channels bot={bot} manager={!owns} used={used} readers={readers} keyMissing={keyMissing} />
      <GiftsCard gifts={gifts} bot={bot} kinds={['channel_token']} />
    </div>
  )
}
