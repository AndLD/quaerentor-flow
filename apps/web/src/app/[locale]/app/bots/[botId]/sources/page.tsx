import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { EditorTitle } from '@/components/bots/editor-title'
import { SourcesLibraryNote } from '@/components/bots/library/sources-library-note'
import { AutomaticSourcesCard } from '@/components/bots/sources/automatic-sources-card'
import { RussiaCard } from '@/components/bots/sources/russia-card'
import { SourcesEditor } from '@/components/bots/sources/sources-editor'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readBotProfile } from '@/lib/bots/library/read-profile'
import { readAutomaticSources, readBotSources, readLibrary } from '@/lib/bots/read-library'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The choice of a bot's sources from the shared library (task 12.15), in the draft where the bot has one and it is shown. */
export default async function SourcesPage({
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
  const { bot, scope } = edited
  const [sources, library, profile, automatic] = await Promise.all([
    readBotSources(botId, scope.view === 'draft'),
    readLibrary(),
    readBotProfile(botId),
    readAutomaticSources(botId)
  ])
  if (sources === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="sources" />
      <DraftEditor botId={bot.id} scope={scope} sitesNote>
        <RussiaCard bot={bot} />
        <SourcesEditor
          botId={botId}
          leavesOut={bot.configuration.sources.leaveOutRussia}
          initialSources={sources}
          library={library}
        />
      </DraftEditor>
      {automatic !== null && (
        <AutomaticSourcesCard botId={botId} automatic={automatic} timeZone={bot.configuration.timeZone} />
      )}
      {profile !== null && <SourcesLibraryNote botId={botId} profile={profile} />}
    </div>
  )
}
