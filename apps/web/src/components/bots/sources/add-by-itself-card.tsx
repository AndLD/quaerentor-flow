'use client'

import type { Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useBotSave } from '@/lib/bots/use-bot-save'

/**
 * The checkbox "Add new sources by itself" on a bot's page of sources (28.8): on at first and for the bots that exist. It is a new version of the bot's
 * settings, saved on its own, and changed by whoever may change the bot's sources. While the service's own switch is off the box says so and cannot be
 * changed: its choice is kept, and works again when the service's switch is on.
 */
export function AddByItselfCard({ bot, serviceAllows }: { bot: Bot; serviceAllows: boolean }): JSX.Element {
  const t = useTranslations('Bots.addByItself')
  const id = useId()
  const [on, setOn] = useState(bot.configuration.sources.outlets.addByItself)
  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setOn(configuration.sources.outlets.addByItself)
    }
  })
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        save.save({
          ...save.configuration,
          sources: {
            ...save.configuration.sources,
            outlets: { ...save.configuration.sources.outlets, addByItself: on }
          }
        })
      }}
    >
      <SettingsCard title={t('cardTitle')} id="add-by-itself">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
          <Checkbox
            id={id}
            checked={on}
            disabled={!serviceAllows}
            aria-describedby={`${id}-reason`}
            onCheckedChange={(next) => {
              save.touch()
              setOn(next === true)
            }}
          />
          <Label htmlFor={id}>{t('label')}</Label>
          <p id={`${id}-reason`} className="col-start-2 text-sm text-muted-foreground">
            {t('reason')}
          </p>
        </div>
        {!serviceAllows && (
          <p role="note" className="rounded-md border border-warning-text/40 p-2 text-sm" data-testid="service-off">
            {t('serviceOff')}
          </p>
        )}
        {serviceAllows && <SaveBar save={save} refused={false} />}
      </SettingsCard>
    </form>
  )
}
