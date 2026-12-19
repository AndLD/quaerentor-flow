import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { PostForm } from '@/components/bots/post/post-form'
import { readBotSetup } from '@/lib/bots/read-bots'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of how a bot's posts look, with the post beside it. */
export default async function PostTemplatePage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const bot = await readBotSetup(botId)
  if (bot === null) notFound()
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <EditorTitle bot={bot} editor="post" />
      <PostForm bot={bot} />
    </div>
  )
}
