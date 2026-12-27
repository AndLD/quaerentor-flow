import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { GuestLibraryNote } from '@/components/bots/sharing/guest-library-note'
import { ManagerPublishNote } from '@/components/bots/sharing/manager-gives-note'
import { isOwner, mayEdit, mayManage } from '@/lib/bots/read-standing'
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
  const edited = await readEditedBot(botId, live !== undefined)
  if (edited === null) notFound()
  const { bot, scope, standing } = edited
  // The public page of a bot, its profile and its switch are its owner's and its manager's, who acts under the owner's name; another guest has the tags, which are among the settings
  const owns = mayManage(standing)
  const [profile, suggested, preview] = await Promise.all([
    owns ? readBotProfile(botId) : null,
    readTagSuggestions(),
    owns ? readBotPreview(botId) : null
  ])
  if (owns && (profile === null || preview === null)) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="library" />
      <GuestFrame botId={bot.id} standing={standing} />
      <DraftEditor botId={bot.id} scope={scope} readOnly={!mayEdit(standing)}>
        <TagsForm bot={bot} suggested={suggested} />
      </DraftEditor>
      {profile !== null && preview !== null ? (
        <>
          {!isOwner(standing) && <ManagerPublishNote />}
          <LibraryProfile botId={bot.id} initial={profile} />
          <LibraryPreview
            bot={preview.bot}
            runs={preview.runs}
            historyHidden={preview.historyHidden}
            profile={profile}
          />
        </>
      ) : (
        <GuestLibraryNote />
      )}
    </div>
  )
}
