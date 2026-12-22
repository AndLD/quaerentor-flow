'use client'

import { type Bot, FIXED_ITEM_KIND, type RequestSecret, type RequestSecretStatus } from '@quaerentor/contracts'
import type { Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import {
  type ItemDraft,
  itemDraftsOf,
  type ItemProblems,
  itemProblemsOf,
  newItem,
  secretsOf,
  type SecretValues,
  withItems
} from '@/lib/bots/items-draft'
import { lineIdsOf, linesWithProblems } from '@/lib/bots/item-lines'
import { useBotSave, useProblemFocus } from '@/lib/bots/use-bot-save'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { ItemFields } from './item-fields'
import { useItemErrors } from './use-item-errors'
import { reached } from '@/lib/limits'

/**
 * The fixed items of a bot, saved together with its configuration; the keys typed for their secret headers are saved after it, since the
 * saved bot must name a header before its key is kept.
 */
export function ItemsForm({
  bot,
  itemLimit,
  savedSecrets
}: {
  bot: Bot
  itemLimit: Limit
  savedSecrets: readonly RequestSecretStatus[]
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const [api] = useState(() => createApiClient())
  const [items, setItems] = useState<readonly ItemDraft[]>(() => itemDraftsOf(bot.configuration))
  const [problems, setProblems] = useState<ItemProblems>({})
  // The line of each item whose form is open: one at a time in an item
  const [opened, setOpened] = useState<Readonly<Record<string, string | undefined>>>({})
  const [secrets, setSecrets] = useState(savedSecrets)
  const [typed, setTyped] = useState<SecretValues>({})
  const [secretFailure, setSecretFailure] = useState<Failure | null>(null)
  const errorsOf = useItemErrors(problems)
  const formRef = useProblemFocus(problems)

  async function saveSecrets(toSave: readonly RequestSecret[]): Promise<void> {
    try {
      for (const body of toSave) {
        const { data, error } = await api.PUT('/bots/{botId}/request-secrets', {
          params: { path: { botId: bot.id } },
          body
        })
        if (data === undefined) {
          setSecretFailure(failureOf(error))
          return
        }
        setSecrets((current) => [...current.filter((secret) => secret.name !== data.name), data])
      }
      setTyped({})
    } catch {
      setSecretFailure(NETWORK_FAILURE)
    }
  }

  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      const toSave = items.flatMap((item) => secretsOf(item, typed))
      setItems(itemDraftsOf(configuration))
      void saveSecrets(toSave)
    }
  })

  const change = (changed: readonly ItemDraft[]): void => {
    save.touch()
    setSecretFailure(null)
    setItems(changed)
  }
  const full = reached(items.length, itemLimit)

  return (
    <form
      ref={formRef}
      noValidate
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        save.touch()
        setSecretFailure(null)
        const found = itemProblemsOf(items)
        setProblems(found)
        // The form of the first line that a save refused is opened in each item, so that no error is hidden in a closed form
        setOpened((current) => ({
          ...current,
          ...Object.fromEntries(
            items.flatMap((item) => [...linesWithProblems(item, found)].slice(0, 1).map((line) => [item.key, line]))
          )
        }))
        if (Object.keys(found).length === 0) save.save(withItems(save.configuration, items))
      }}
    >
      {full && <p className="text-sm text-muted-foreground">{t('limit', { limit: itemLimit })}</p>}
      {save.configuration.topics.map((topic) => (
        <SettingsCard selectable key={topic.id} title={topic.name}>
          {topic.parts.length > 0 ? (
            <p className="text-sm text-muted-foreground">{t('inParts')}</p>
          ) : (
            <div className="grid min-w-0 gap-6">
              {items
                .filter((item) => item.topicId === topic.id)
                .map((item, index) => (
                  <fieldset key={item.key} className="grid min-w-0 gap-4 rounded-md border p-4">
                    <legend className="px-1 font-medium">{t('item', { number: index + 1 })}</legend>
                    <ItemFields
                      botId={bot.id}
                      item={item}
                      sources={save.configuration.sources.sources}
                      secrets={secrets}
                      typed={typed}
                      errorsOf={errorsOf}
                      opened={opened[item.key]}
                      invalid={linesWithProblems(item, problems)}
                      onOpen={(line) => {
                        setOpened((current) => ({ ...current, [item.key]: line }))
                      }}
                      onType={(name, value) => {
                        save.touch()
                        setTyped((current) => ({ ...current, [name]: value }))
                      }}
                      onChange={(changed) => {
                        change(items.map((one) => (one.key === changed.key ? changed : one)))
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="justify-self-start"
                      onClick={() => {
                        change(items.filter((one) => one.key !== item.key))
                      }}
                    >
                      {t('remove', { number: index + 1 })}
                    </Button>
                  </fieldset>
                ))}
              <div className="flex flex-wrap gap-2">
                {Object.values(FIXED_ITEM_KIND).map((kind) => (
                  <Button
                    key={kind}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={full}
                    onClick={() => {
                      const added = newItem(topic.id, kind)
                      change([...items, added])
                      // A new item opens its first line, where it is filled
                      setOpened((current) => ({ ...current, [added.key]: lineIdsOf(added)[0] }))
                    }}
                  >
                    {t(`add.${kind}`)}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </SettingsCard>
      ))}
      <SaveBar save={save} refused={Object.keys(problems).length > 0} />
      <FormFailure failure={secretFailure} />
    </form>
  )
}
