import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { SourcesEditor } from '@/components/bots/sources/sources-editor'
import { readBotSetup } from '@/lib/bots/read-bots'
import { readBotSources, readLibrary } from '@/lib/bots/read-library'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The choice of a bot's sources from the shared library (task 12.15). */
export default async function SourcesPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, sources, library] = await Promise.all([readBotSetup(botId), readBotSources(botId), readLibrary()])
  if (bot === null || sources === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="sources" />
      <SourcesEditor botId={botId} initialSources={sources} library={library} />
    </div>
  )
}
