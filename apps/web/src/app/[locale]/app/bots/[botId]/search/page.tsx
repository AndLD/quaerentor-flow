import { API_KEY_PROVIDER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { CriteriaForm } from '@/components/bots/criteria/criteria-form'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { mayEdit, mayManage } from '@/lib/bots/read-standing'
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
  const [edited, usage] = await Promise.all([readEditedBot(botId, live !== undefined), readLimits()])
  if (edited === null) notFound()
  const { bot, scope, standing } = edited
  // The keys of a bot are its owner's: what a guest sees of the search is the settings, and no word of a missing key
  const hasTavilyKey = mayManage(standing) ? await hasKeyOf(API_KEY_PROVIDER.Tavily, botId) : true
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="search" />
      <GuestFrame botId={bot.id} standing={standing} />
      <DraftEditor botId={bot.id} scope={scope} readOnly={!mayEdit(standing)}>
        <CriteriaForm bot={bot} topicLimit={usage.limits.topicsPerBot} hasTavilyKey={hasTavilyKey} />
      </DraftEditor>
    </div>
  )
}
