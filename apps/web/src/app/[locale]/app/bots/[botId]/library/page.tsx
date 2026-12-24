import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { EditorTitle } from '@/components/bots/editor-title'
import { LibraryProfile } from '@/components/bots/library/library-profile'
import { TagsForm } from '@/components/bots/library/tags-form'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readBotProfile, readTagSuggestions } from '@/lib/bots/library/read-profile'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of a bot's place in the bots library: its tags, the switch that publishes it, and its public profile. */
export default async function LibraryPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  searchParams: Promise<{ live?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const { live } = await searchParams
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [edited, profile, suggested] = await Promise.all([
    readEditedBot(botId, live !== undefined),
    readBotProfile(botId),
    readTagSuggestions()
  ])
  if (edited === null || profile === null) notFound()
  const { bot, scope } = edited
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="library" />
      <DraftEditor botId={bot.id} scope={scope}>
        <TagsForm bot={bot} suggested={suggested} />
      </DraftEditor>
      <LibraryProfile botId={bot.id} initial={profile} />
    </div>
  )
}
