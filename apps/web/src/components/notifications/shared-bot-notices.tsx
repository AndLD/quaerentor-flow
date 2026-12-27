'use client'

import { chooseSharedBotNoticeSchema, type SharedBotNotice } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Checkbox } from '@/components/ui/checkbox'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** One bot that is shared with the user as an editor: the box says whether they are told what goes wrong with it. */
function SharedBotRow({ bot }: { bot: SharedBotNotice }): JSX.Element {
  const t = useTranslations('NotificationSettings.sharedBots')
  const [api] = useState(() => createApiClient())
  const [trouble, setTrouble] = useState(bot.trouble)
  const form = useApiForm({
    schema: chooseSharedBotNoticeSchema,
    send: (body) =>
      api.PUT('/notifications/shared-bots/{sharedBotId}', { params: { path: { sharedBotId: bot.botId } }, body }),
    onSuccess: (_, answer) => {
      setTrouble(answer.trouble)
    }
  })
  return (
    <li className="grid gap-1">
      <label className="flex items-center gap-3 text-sm">
        <Checkbox
          aria-label={t('troubleOn', { bot: bot.botName })}
          checked={trouble}
          disabled={form.pending}
          onCheckedChange={(state) => {
            void form.run({ trouble: state === true })
          }}
        />
        <span className="break-words hyphens-auto">{bot.botName}</span>
      </label>
      <FormFailure failure={form.failure} />
    </li>
  )
}

/**
 * The bots that are shared with the user as an editor, each with a box: what goes wrong with a bot is told to its owner, and an editor may be told the same,
 * by their own choices of channels; it is off at first (task 22.5).
 */
export function SharedBotNotices({ bots }: { bots: readonly SharedBotNotice[] }): JSX.Element | null {
  const t = useTranslations('NotificationSettings.sharedBots')
  if (bots.length === 0) return null
  return (
    <section aria-labelledby="shared-bots-title" className="grid gap-3 rounded-lg border p-3">
      <h2 id="shared-bots-title" className="font-medium">
        {t('title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <ul className="grid gap-2">
        {bots.map((bot) => (
          <SharedBotRow key={bot.botId} bot={bot} />
        ))}
      </ul>
    </section>
  )
}
