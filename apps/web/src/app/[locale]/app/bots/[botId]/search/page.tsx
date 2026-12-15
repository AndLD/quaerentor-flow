import { API_KEY_PROVIDER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { CriteriaForm } from '@/components/bots/criteria/criteria-form'
import { EditorTitle } from '@/components/bots/editor-title'
import { hasKeyOf, readBotSetup } from '@/lib/bots/read-bots'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of what a bot looks for: its topics, the words it leaves out and its sources. */
export default async function SearchCriteriaPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, usage, hasTavilyKey] = await Promise.all([
    readBotSetup(botId),
    readLimits(),
    hasKeyOf(API_KEY_PROVIDER.Tavily)
  ])
  if (bot === null) notFound()
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="search" />
      <CriteriaForm bot={bot} topicLimit={usage.limits.topicsPerBot} hasTavilyKey={hasTavilyKey} />
    </div>
  )
}
