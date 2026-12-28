import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { mayEdit, mayManage } from '@/lib/bots/read-standing'
import { ItemsForm } from '@/components/bots/items/items-form'
import { DraftEditor } from '@/components/bots/draft/draft-scope'
import { readRequestSecrets } from '@/lib/bots/read-bots'
import { readEditedBot } from '@/lib/bots/edited-bot'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The editor of a bot's fixed items and of the requests that fill them. */
export default async function FixedItemsPage({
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
  const secrets = await readRequestSecrets(botId)
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="items" />
      <GuestFrame botId={bot.id} standing={standing} />
      <DraftEditor botId={bot.id} scope={scope} readOnly={!mayEdit(standing)}>
        <ItemsForm
          bot={bot}
          itemLimit={usage.limits.fixedItemsPerBot}
          savedSecrets={secrets}
          ownsKeys={mayManage(standing)}
        />
      </DraftEditor>
    </div>
  )
}
