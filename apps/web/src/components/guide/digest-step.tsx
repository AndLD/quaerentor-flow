'use client'

import type { Bot } from '@quaerentor/contracts'
import { type JSX, useState } from 'react'
import { DigestCard } from '@/components/bots/channels/digest-card'
import { useRouter } from '@/i18n/navigation'

/** The step of the digest: the card of the channels' page that joins the private chat and switches the digest on, with the guide kept in step. */
export function DigestStep({ bot: read }: { bot: Bot }): JSX.Element {
  const router = useRouter()
  const [bot, setBot] = useState(read)
  return (
    <DigestCard
      bot={bot}
      onChanged={(next) => {
        setBot(next)
        router.refresh()
      }}
    />
  )
}
