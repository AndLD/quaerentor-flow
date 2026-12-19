import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { ChannelSteps } from '@/components/bots/channels/channel-steps'
import { Channels } from '@/components/bots/channels/channels'
import { EditorTitle } from '@/components/bots/editor-title'
import { readBotSetup } from '@/lib/bots/read-bots'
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
  const bot = await readBotSetup(botId)
  if (bot === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="channels" />
      <ChannelSteps />
      <Channels bot={bot} />
    </div>
  )
}
