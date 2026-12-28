'use client'

import { type Bot, FIXED_ITEM_KIND, type RequestSecretStatus } from '@quaerentor/contracts'
import type { Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { SaveBar } from '@/components/bots/save-bar'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import {
  type ItemDraft,
  itemDraftsOf,
  type ItemProblems,
  itemProblemsOf,
  newItem,
  type SecretUseOnPage,
  secretOriginsOfUses,
  secretUsesOfItems,
  type SecretValues,
  withItems
} from '@/lib/bots/items-draft'
import { lineIdsOf, linesWithProblems } from '@/lib/bots/item-lines'
import { useBotSave, useProblemFocus } from '@/lib/bots/use-bot-save'
import { ItemFields } from './item-fields'
import { OwnsKeysContext } from './owns-keys'
import { type SecretPlaces, SecretsCard } from './secrets-card'
import { useItemErrors } from './use-item-errors'
import { reached } from '@/lib/limits'

/**
 * The fixed items of a bot, saved together with its configuration, and the secrets of its requests (I-196), whose values are saved apart and at
 * once, since a value is never part of the settings.
 */
export function ItemsForm({
  bot,
  itemLimit,
  savedSecrets,
  ownsKeys = true
}: {
  bot: Bot
  itemLimit: Limit
  savedSecrets: readonly RequestSecretStatus[]
  /** The visitor is the bot's owner, who alone gives a key; a guest sees the names and the addresses each is given for (task 22.4). */
  ownsKeys?: boolean
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const [items, setItems] = useState<readonly ItemDraft[]>(() => itemDraftsOf(bot.configuration))
  const [problems, setProblems] = useState<ItemProblems>({})
  // The line of each item whose form is open: one at a time in an item
  const [opened, setOpened] = useState<Readonly<Record<string, string | undefined>>>({})
  const [secrets, setSecrets] = useState(savedSecrets)
  const [typed, setTyped] = useState<SecretValues>({})
  const errorsOf = useItemErrors(problems)
  const formRef = useProblemFocus(problems)

  const save = useBotSave(bot, {
    onSaved: (configuration) => {
      setItems(itemDraftsOf(configuration))
    }
  })

  const change = (changed: readonly ItemDraft[]): void => {
    save.touch()
    setItems(changed)
  }
  const type = (name: string, value: string): void => {
    setTyped((current) => ({ ...current, [name]: value }))
  }
  const saved = (status: RequestSecretStatus): void => {
    setSecrets((current) => [...current.filter((secret) => secret.name !== status.name), status])
  }
  const uses = secretUsesOfItems(save.configuration.topics, items)
  const places = secretPlacesOf(uses, (use) =>
    t('secretPlace', { topic: use.topic, item: use.item, request: use.request, host: use.host })
  )
  // A value is given for the origins of the requests that use it now, and sent to no other (22.2)
  const origins = secretOriginsOfUses(uses)
  const full = reached(items.length, itemLimit)

  return (
    <OwnsKeysContext.Provider value={ownsKeys}>
      <form
        ref={formRef}
        noValidate
        method="post"
        className="grid gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          save.touch()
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
        <SecretsCard
          botId={bot.id}
          canGive={ownsKeys}
          saved={secrets}
          places={places}
          origins={origins}
          typed={typed}
          onType={type}
          onSaved={saved}
          onRemoved={(name) => {
            setSecrets((current) => current.filter((secret) => secret.name !== name))
          }}
        />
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
                        origins={origins}
                        typed={typed}
                        errorsOf={errorsOf}
                        opened={opened[item.key]}
                        invalid={linesWithProblems(item, problems)}
                        onOpen={(line) => {
                          setOpened((current) => ({ ...current, [item.key]: line }))
                        }}
                        onType={type}
                        onSecretSaved={saved}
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
      </form>
    </OwnsKeysContext.Provider>
  )
}

/** The places each secret is used at, by its name, written by `place`. */
function secretPlacesOf(uses: readonly SecretUseOnPage[], place: (use: SecretUseOnPage) => string): SecretPlaces {
  const places: Record<string, string[]> = {}
  for (const use of uses) (places[use.name] ??= []).push(place(use))
  return places
}
