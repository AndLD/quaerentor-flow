import { API_KEY_PROVIDER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { CriteriaForm } from '@/components/bots/criteria/criteria-form'
import { EditorTitle } from '@/components/bots/editor-title'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { hasKeyOf } from '@/lib/bots/read-bots'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of what a bot looks for: its topics, the words it leaves out and its sources. */
export default async function SearchCriteriaPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; botId: string }>
  searchParams: Promise<{ live?: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  const { live } = await searchParams
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [edited, usage, hasTavilyKey] = await Promise.all([
    readEditedBot(botId, live !== undefined),
    readLimits(),
    hasKeyOf(API_KEY_PROVIDER.Tavily, botId)
  ])
  if (edited === null) notFound()
  const { bot, scope } = edited
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="search" />
      <DraftEditor botId={bot.id} scope={scope}>
        <CriteriaForm bot={bot} topicLimit={usage.limits.topicsPerBot} hasTavilyKey={hasTavilyKey} />
      </DraftEditor>
    </div>
  )
}
