import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { EditorTitle } from '@/components/bots/editor-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { GuestKeysNote } from '@/components/bots/sharing/guest-keys-note'
import { BotKeyCard } from '@/components/keys/bot-key-card'
import { KeysNotes } from '@/components/keys/keys-notes'
import { ServiceKeysNotice } from '@/components/keys/service-keys-notice'
import { readBotSetup } from '@/lib/bots/read-bots'
import { isOwner, readStanding } from '@/lib/bots/read-standing'
import { KEY_PROVIDERS } from '@/lib/keys/providers'
import { readBotKeys, readKeyList } from '@/lib/keys/read-keys'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** The keys of one bot: for each provider, the bot's own key beside the account's, which it uses while it has none (I-188). */
export default async function BotKeysPage({
  params
}: {
  params: Promise<{ locale: string; botId: string }>
}): Promise<JSX.Element> {
  const { locale, botId } = await params
  await requireAccount(locale, AREA_PATH.Cabinet)
  const [bot, standing] = await Promise.all([readBotSetup(botId), readStanding(botId)])
  if (bot === null || standing === null) notFound()
  // The keys of a bot are its owner's, and so is the page that gives them (task 22.4)
  if (!isOwner(standing)) {
    return (
      <div className="mx-auto grid max-w-2xl gap-6">
        <EditorTitle bot={bot} editor="keys" />
        <GuestFrame botId={bot.id} standing={standing} />
        <GuestKeysNote />
      </div>
    )
  }
  const [own, { keys: account, serviceKeys }] = await Promise.all([readBotKeys(botId), readKeyList()])
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <EditorTitle bot={bot} editor="keys" />
      {serviceKeys ? <ServiceKeysNotice /> : <KeysNotes />}
      {KEY_PROVIDERS.filter(({ provider }) => !serviceKeys || own.some((status) => status.provider === provider)).map(
        ({ provider, name, keysUrl }) => (
          <BotKeyCard
            key={provider}
            botId={bot.id}
            provider={provider}
            name={name}
            keysUrl={keysUrl}
            own={own.find((status) => status.provider === provider) ?? null}
            account={account.find((status) => status.provider === provider) ?? null}
          />
        )
      )}
    </div>
  )
}
