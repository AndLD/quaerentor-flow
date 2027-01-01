'use client'

import {
  PLAN_CHOICE_BOT_STATE,
  type PlanChoice,
  type PlanChoiceBot,
  savePlanChoiceSchema,
  UNLIMITED
} from '@quaerentor/contracts'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

type Limit = number | typeof UNLIMITED

/** What the page holds for each bot: whether it stays active, and which of its topics, fixed items and guests. */
interface Kept {
  readonly bots: ReadonlySet<string>
  readonly topics: Readonly<Record<string, ReadonlySet<string>>>
  readonly items: Readonly<Record<string, ReadonlySet<string>>>
  readonly guests: Readonly<Record<string, ReadonlySet<string>>>
}

const atMost = (count: number, limit: Limit): boolean => limit === UNLIMITED || count <= limit
const first = <Item,>(items: readonly Item[], limit: Limit): readonly Item[] =>
  limit === UNLIMITED ? items : items.slice(0, limit)

/** What a bot keeps when the user turns it on: its first topics, the first fixed items of those, the guests who came first, as the service would keep them. */
function defaultsOf(bot: PlanChoiceBot, limits: PlanChoice['limits']): Pick<Kept, 'topics' | 'items' | 'guests'> {
  const topics = first(bot.topics, limits.topicsPerBot === UNLIMITED ? UNLIMITED : Math.max(1, limits.topicsPerBot))
  const items = first(
    topics.flatMap((topic) => topic.fixedItems),
    limits.fixedItemsPerBot
  )
  const guests = first(bot.guests, limits.guestsPerBot)
  return {
    topics: { [bot.id]: new Set(topics.map(({ id }) => id)) },
    items: { [bot.id]: new Set(items.map(({ id }) => id)) },
    guests: { [bot.id]: new Set(guests.map(({ userId }) => userId)) }
  }
}

function startOf(choice: PlanChoice): Kept {
  const kept = choice.bots.filter(({ state }) => state === PLAN_CHOICE_BOT_STATE.Active)
  const pick = <Item,>(
    of: (bot: PlanChoiceBot) => readonly Item[],
    id: (item: Item) => string,
    on: (item: Item) => boolean
  ): Record<string, ReadonlySet<string>> =>
    Object.fromEntries(kept.map((bot) => [bot.id, new Set(of(bot).filter(on).map(id))]))
  return {
    bots: new Set(kept.map(({ id }) => id)),
    topics: pick(
      (bot) => bot.topics,
      ({ id }) => id,
      ({ kept: on }) => on
    ),
    items: pick(
      (bot) => bot.topics.flatMap((topic) => topic.fixedItems),
      ({ id }) => id,
      ({ kept: on }) => on
    ),
    guests: pick(
      (bot) => bot.guests,
      ({ userId }) => userId,
      ({ kept: on }) => on
    )
  }
}

const toggled = (set: ReadonlySet<string> | undefined, id: string, on: boolean): ReadonlySet<string> => {
  const next = new Set(set)
  if (on) next.add(id)
  else next.delete(id)
  return next
}

const listOf = (kept: Readonly<Record<string, ReadonlySet<string>>>, botId: string): string[] => [
  ...(kept[botId] ?? [])
]

/** The body the page sends: the bots kept, and for each the topics, the fixed items and the guests that stay. */
function bodyOf(kept: Kept): unknown {
  const ids = [...kept.bots]
  return {
    bots: ids,
    topics: Object.fromEntries(ids.map((id) => [id, listOf(kept.topics, id)])),
    fixedItems: Object.fromEntries(ids.map((id) => [id, listOf(kept.items, id)])),
    guests: Object.fromEntries(ids.map((id) => [id, listOf(kept.guests, id)]))
  }
}

/** Whether what the page holds is within the plan's limits, so that the service will not refuse it. */
function fits(choice: PlanChoice, kept: Kept): boolean {
  const { limits } = choice
  if (!atMost(kept.bots.size, limits.bots)) return false
  return choice.bots
    .filter(({ id }) => kept.bots.has(id))
    .every(({ id }) => {
      const topics = kept.topics[id]?.size ?? 0
      const topicLimit: Limit = limits.topicsPerBot === UNLIMITED ? UNLIMITED : Math.max(1, limits.topicsPerBot)
      return (
        topics >= 1 &&
        atMost(topics, topicLimit) &&
        atMost(kept.items[id]?.size ?? 0, limits.fixedItemsPerBot) &&
        (kept.guests[id]?.size ?? 0) <= limits.guestsPerBot
      )
    })
}

function Counter({ label, used, limit }: { label: string; used: number; limit: Limit }): JSX.Element {
  const t = useTranslations('PlanChoice')
  const over = !atMost(used, limit)
  return (
    <p className={over ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
      {label}: {limit === UNLIMITED ? t('counterUnlimited', { used }) : t('counter', { used, limit })}
    </p>
  )
}

function Choose({
  id,
  label,
  checked,
  disabled,
  onChange
}: {
  id: string
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}): JSX.Element {
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(on) => {
          onChange(on === true)
        }}
      />
      <label htmlFor={id} data-selectable className="min-w-0 pt-0.5 text-sm wrap-anywhere">
        {label}
      </label>
    </div>
  )
}

/**
 * What stays active after the plan shrank (task 17.9): the user's bots, and for each one they keep its topics, fixed items and guests, within the limits of the
 * plan. What they leave out is paused, never deleted, and comes back when the plan allows it. It shows nothing but a line for an account with nothing paused.
 */
export function PlanChoiceForm({ choice }: { choice: PlanChoice }): JSX.Element {
  const t = useTranslations('PlanChoice')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [kept, setKept] = useState(() => startOf(choice))
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: savePlanChoiceSchema,
    send: (body) => api.PUT('/billing/plan-choice', { body }),
    onSuccess: () => {
      setSaved(true)
      router.refresh()
    }
  })
  if (!choice.open) {
    return (
      <p role="status" data-testid="plan-choice-none" className="rounded-lg border p-4 text-sm">
        {t('none')}
      </p>
    )
  }
  const { limits } = choice
  const canSave = fits(choice, kept) && kept.bots.size >= 1
  const topicLimit: Limit = limits.topicsPerBot === UNLIMITED ? UNLIMITED : Math.max(1, limits.topicsPerBot)

  function turn(bot: PlanChoiceBot, on: boolean): void {
    setSaved(false)
    setKept((now) => ({
      bots: toggled(now.bots, bot.id, on),
      // A bot turned on keeps what the service would keep of it; one turned off keeps nothing on the page
      topics: { ...now.topics, ...(on ? defaultsOf(bot, limits).topics : { [bot.id]: new Set<string>() }) },
      items: { ...now.items, ...(on ? defaultsOf(bot, limits).items : { [bot.id]: new Set<string>() }) },
      guests: { ...now.guests, ...(on ? defaultsOf(bot, limits).guests : { [bot.id]: new Set<string>() }) }
    }))
  }

  function change(field: 'topics' | 'items' | 'guests', botId: string, id: string, on: boolean): void {
    setSaved(false)
    setKept((now) => ({ ...now, [field]: { ...now[field], [botId]: toggled(now[field][botId], id, on) } }))
  }

  return (
    <form
      data-testid="plan-choice"
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run(bodyOf(kept))
      }}
    >
      <Counter label={t('bots')} used={kept.bots.size} limit={limits.bots} />
      {choice.bots.map((bot) => {
        const on = kept.bots.has(bot.id)
        const paused = bot.state === PLAN_CHOICE_BOT_STATE.Paused
        return (
          <fieldset key={bot.id} data-testid={`plan-choice-bot-${bot.id}`} className="grid gap-3 rounded-lg border p-4">
            <legend className="px-1 text-base font-semibold wrap-anywhere" data-selectable>
              {bot.name}
            </legend>
            <p className="text-sm text-muted-foreground">{t(`state.${bot.state}`)}</p>
            {paused ? null : (
              <Choose
                id={`keep-${bot.id}`}
                label={t('keepBot')}
                checked={on}
                disabled={!on && !atMost(kept.bots.size + 1, limits.bots)}
                onChange={(next) => {
                  turn(bot, next)
                }}
              />
            )}
            {on && (
              <div className="grid gap-4 border-t pt-3">
                <div className="grid gap-2">
                  <h3 className="text-sm font-semibold">{t('topics')}</h3>
                  <Counter label={t('topics')} used={kept.topics[bot.id]?.size ?? 0} limit={topicLimit} />
                  {bot.topics.map((topic) => {
                    const topicOn = kept.topics[bot.id]?.has(topic.id) === true
                    return (
                      <div key={topic.id} className="grid gap-2">
                        <Choose
                          id={`topic-${bot.id}-${topic.id}`}
                          label={topic.name}
                          checked={topicOn}
                          disabled={!topicOn && !atMost((kept.topics[bot.id]?.size ?? 0) + 1, topicLimit)}
                          onChange={(next) => {
                            change('topics', bot.id, topic.id, next)
                          }}
                        />
                        {topicOn &&
                          topic.fixedItems.map((item) => {
                            const itemOn = kept.items[bot.id]?.has(item.id) === true
                            return (
                              <div key={item.id} className="ms-8">
                                <Choose
                                  id={`item-${bot.id}-${item.id}`}
                                  label={t('fixedItem', { label: item.label })}
                                  checked={itemOn}
                                  disabled={
                                    !itemOn && !atMost((kept.items[bot.id]?.size ?? 0) + 1, limits.fixedItemsPerBot)
                                  }
                                  onChange={(next) => {
                                    change('items', bot.id, item.id, next)
                                  }}
                                />
                              </div>
                            )
                          })}
                      </div>
                    )
                  })}
                </div>
                {bot.guests.length > 0 && (
                  <div className="grid gap-2">
                    <h3 className="text-sm font-semibold">{t('guests')}</h3>
                    <Counter label={t('guests')} used={kept.guests[bot.id]?.size ?? 0} limit={limits.guestsPerBot} />
                    {bot.guests.map((guest) => {
                      const guestOn = kept.guests[bot.id]?.has(guest.userId) === true
                      return (
                        <Choose
                          key={guest.userId}
                          id={`guest-${bot.id}-${guest.userId}`}
                          label={guest.label}
                          checked={guestOn}
                          disabled={!guestOn && (kept.guests[bot.id]?.size ?? 0) + 1 > limits.guestsPerBot}
                          onChange={(next) => {
                            change('guests', bot.id, guest.userId, next)
                          }}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </fieldset>
        )
      })}
      <FormFailure failure={form.failure} />
      {saved && (
        <p role="status" data-testid="plan-choice-saved" className="text-sm">
          {t('saved')}
        </p>
      )}
      <div>
        <Button type="submit" disabled={form.pending || !canSave}>
          <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
        </Button>
      </div>
    </form>
  )
}
