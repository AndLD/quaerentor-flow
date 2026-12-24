'use client'

import type { Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { LeaveOutRussiaField } from '@/components/bots/leave-out-russia-field'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { useBotSave } from '@/lib/bots/use-bot-save'

/**
 * The option "Leave out media from Russia" on a bot's page of sources, where every user finds it whatever the bot's language and their place
 * (I-94). It is saved on its own: nothing else of the bot's configuration changes with it.
 */
export function RussiaCard({ bot }: { bot: Bot }): JSX.Element {
  const t = useTranslations('Bots.russia')
  const [on, setOn] = useState(bot.configuration.sources.leaveOutRussia)
  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setOn(configuration.sources.leaveOutRussia)
    }
  })
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        save.save({ ...save.configuration, sources: { ...save.configuration.sources, leaveOutRussia: on } })
      }}
    >
      <SettingsCard title={t('cardTitle')}>
        <LeaveOutRussiaField
          checked={on}
          onChange={(checked) => {
            save.touch()
            setOn(checked)
          }}
        />
        <SaveBar save={save} refused={false} />
      </SettingsCard>
    </form>
  )
}
