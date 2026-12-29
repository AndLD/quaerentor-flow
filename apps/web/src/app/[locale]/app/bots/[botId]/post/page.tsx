import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { mayEdit } from '@/lib/bots/read-standing'
import { PostForm } from '@/components/bots/post/post-form'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readBotReaders } from '@/lib/bots/read-readers'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of how a bot's posts look, with the post beside it. */
export default async function PostTemplatePage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  searchParams: Promise<{ live?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const { live } = await searchParams
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const edited = await readEditedBot(botId, live !== undefined)
  if (edited === null) notFound()
  const { bot, scope, standing } = edited
  // The languages of the bot's readers, for the owner who holds `readers.manage` alone: the language of the posts is warned of where it differs from theirs
  const readers = await readBotReaders(botId, standing)
  const readerLanguages = readers?.readers.filter(({ state }) => state === 'active').map(({ language }) => language)
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <EditorTitle bot={bot} editor="post" />
      <GuestFrame botId={bot.id} standing={standing} />
      <DraftEditor botId={bot.id} scope={scope} readOnly={!mayEdit(standing)}>
        <PostForm bot={bot} timeZone={account.timeZone} {...(readerLanguages !== undefined && { readerLanguages })} />
      </DraftEditor>
    </div>
  )
}
