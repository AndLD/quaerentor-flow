import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { ItemsForm } from '@/components/bots/items/items-form'
import { readBotSetup, readRequestSecrets } from '@/lib/bots/read-bots'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of a bot's fixed items and of the requests that fill them. */
export default async function FixedItemsPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, usage] = await Promise.all([readBotSetup(botId), readLimits()])
  if (bot === null) notFound()
  const secrets = await readRequestSecrets(botId)
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="items" />
      <ItemsForm bot={bot} itemLimit={usage.limits.fixedItemsPerBot} savedSecrets={secrets} />
    </div>
  )
}
