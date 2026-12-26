import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { EditorTitle } from '@/components/bots/editor-title'
import { LibraryPreview } from '@/components/bots/library/library-preview'
import { LibraryProfile } from '@/components/bots/library/library-profile'
import { TagsForm } from '@/components/bots/library/tags-form'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readBotPreview, readBotProfile, readTagSuggestions } from '@/lib/bots/library/read-profile'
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
  const [edited, profile, suggested, preview] = await Promise.all([
    readEditedBot(botId, live !== undefined),
    readBotProfile(botId),
    readTagSuggestions(),
    readBotPreview(botId)
  ])
  if (edited === null || profile === null || preview === null) notFound()
  const { bot, scope } = edited
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="library" />
      <DraftEditor botId={bot.id} scope={scope}>
        <TagsForm bot={bot} suggested={suggested} />
      </DraftEditor>
      <LibraryProfile botId={bot.id} initial={profile} />
      <LibraryPreview bot={preview.bot} runs={preview.runs} historyHidden={preview.historyHidden} profile={profile} />
    </div>
  )
}
