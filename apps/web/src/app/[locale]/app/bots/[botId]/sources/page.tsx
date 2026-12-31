import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { mayEdit, mayManage } from '@/lib/bots/read-standing'
import { SourcesLibraryNote } from '@/components/bots/library/sources-library-note'
import { AddByItselfCard } from '@/components/bots/sources/add-by-itself-card'
import { AutomaticSourcesCard } from '@/components/bots/sources/automatic-sources-card'
import { RussiaCard } from '@/components/bots/sources/russia-card'
import { SourcesEditor } from '@/components/bots/sources/sources-editor'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readBotProfile } from '@/lib/bots/library/read-profile'
import { readAutomaticSources, readBotSources, readBotsTakeSources, readLibrary } from '@/lib/bots/read-library'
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
  const { bot, scope, standing } = edited
  const [sources, library, profile, automatic, serviceAllows] = await Promise.all([
    readBotSources(botId, scope.view === 'draft'),
    readLibrary(),
    mayManage(standing) ? readBotProfile(botId) : null,
    readAutomaticSources(botId),
    readBotsTakeSources()
  ])
  if (sources === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="sources" />
      <GuestFrame botId={bot.id} standing={standing} />
      <DraftEditor botId={bot.id} scope={scope} readOnly={!mayEdit(standing)} sitesNote>
        <RussiaCard bot={bot} />
        <AddByItselfCard bot={bot} serviceAllows={serviceAllows} />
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
