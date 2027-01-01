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

/** What the page holds of a bot that stays active: which of its topics, fixed items and guests stay. */
interface Held {
  readonly topics: ReadonlySet<string>
  readonly items: ReadonlySet<string>
  readonly guests: ReadonlySet<string>
}

/** The bots that stay active, each with what it keeps. */
type Kept = Readonly<Record<string, Held>>

type Part = keyof Held

const atMost = (count: number, limit: Limit): boolean => limit === UNLIMITED || count <= limit
const first = <Item,>(items: readonly Item[], limit: Limit): readonly Item[] =>
  limit === UNLIMITED ? items : items.slice(0, limit)
/** A bot keeps at least one topic, whatever the plan says. */
const topicLimitOf = (limit: Limit): Limit => (limit === UNLIMITED ? limit : Math.max(1, limit))

/** What a bot keeps when the user turns it on: its first topics, the first fixed items of those, the guests who came first, as the service would keep them. */
function defaultsOf(bot: PlanChoiceBot, limits: PlanChoice['limits']): Held {
  const topics = first(bot.topics, topicLimitOf(limits.topicsPerBot))
  const items = first(
    topics.flatMap((topic) => topic.fixedItems),
    limits.fixedItemsPerBot
  )
  return {
    topics: new Set(topics.map(({ id }) => id)),
    items: new Set(items.map(({ id }) => id)),
    guests: new Set(first(bot.guests, limits.guestsPerBot).map(({ userId }) => userId))
  }
}

/** What the service keeps now: the bots that are active, and of each what it did not leave out. */
function startOf(choice: PlanChoice): Kept {
  return Object.fromEntries(
    choice.bots
      .filter(({ state }) => state === PLAN_CHOICE_BOT_STATE.Active)
      .map((bot) => [
        bot.id,
        {
          topics: new Set(bot.topics.filter(({ kept }) => kept).map(({ id }) => id)),
          items: new Set(
            bot.topics.flatMap((topic) => topic.fixedItems.filter(({ kept }) => kept).map(({ id }) => id))
          ),
          guests: new Set(bot.guests.filter(({ kept }) => kept).map(({ userId }) => userId))
        }
      ])
  )
}

const toggled = (set: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> => {
  const next = new Set(set)
  if (on) next.add(id)
  else next.delete(id)
  return next
}

/** The body the page sends: the bots kept, and for each the topics, the fixed items and the guests that stay. */
function bodyOf(kept: Kept): unknown {
  const listed = (part: Part): Record<string, string[]> =>
    Object.fromEntries(Object.entries(kept).map(([id, held]) => [id, [...held[part]]]))
  return { bots: Object.keys(kept), topics: listed('topics'), fixedItems: listed('items'), guests: listed('guests') }
}

/** Whether what the page holds is within the plan's limits, so that the service will not refuse it. */
function fits({ limits }: PlanChoice, kept: Kept): boolean {
  return (
    atMost(Object.keys(kept).length, limits.bots) &&
    Object.values(kept).every(
      ({ topics, items, guests }) =>
        topics.size >= 1 &&
        atMost(topics.size, topicLimitOf(limits.topicsPerBot)) &&
        atMost(items.size, limits.fixedItemsPerBot) &&
        guests.size <= limits.guestsPerBot
    )
  )
}

function Counter({ label, used, limit }: { label: string; used: number; limit: Limit }): JSX.Element {
  const t = useTranslations('PlanChoice')
  return (
    <p className={atMost(used, limit) ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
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
  disabled: boolean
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
  const topicLimit = topicLimitOf(limits.topicsPerBot)
  const botCount = Object.keys(kept).length

  function turn(bot: PlanChoiceBot, on: boolean): void {
    setSaved(false)
    // A bot turned on keeps what the service would keep of it; one turned off keeps nothing on the page
    setKept((now) => {
      const rest = Object.fromEntries(Object.entries(now).filter(([id]) => id !== bot.id))
      return on ? { ...rest, [bot.id]: defaultsOf(bot, limits) } : rest
    })
  }

  function change(part: Part, botId: string, id: string, on: boolean): void {
    setSaved(false)
    setKept((now) => {
      const held = now[botId]
      return held === undefined ? now : { ...now, [botId]: { ...held, [part]: toggled(held[part], id, on) } }
    })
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
      <Counter label={t('bots')} used={botCount} limit={limits.bots} />
      {choice.bots.map((bot) => {
        const held = kept[bot.id]
        return (
          <fieldset key={bot.id} data-testid={`plan-choice-bot-${bot.id}`} className="grid gap-3 rounded-lg border p-4">
            <legend className="px-1 text-base font-semibold wrap-anywhere" data-selectable>
              {bot.name}
            </legend>
            <p className="text-sm text-muted-foreground">{t(`state.${bot.state}`)}</p>
            {bot.state !== PLAN_CHOICE_BOT_STATE.Paused && (
              <Choose
                id={`keep-${bot.id}`}
                label={t('keepBot')}
                checked={held !== undefined}
                disabled={held === undefined && !atMost(botCount + 1, limits.bots)}
                onChange={(on) => {
                  turn(bot, on)
                }}
              />
            )}
            {held !== undefined && (
              <div className="grid gap-4 border-t pt-3">
                <div className="grid gap-2">
                  <h3 className="text-sm font-semibold">{t('topics')}</h3>
                  <Counter label={t('topics')} used={held.topics.size} limit={topicLimit} />
                  {bot.topics.map((topic) => {
                    const topicOn = held.topics.has(topic.id)
                    return (
                      <div key={topic.id} className="grid gap-2">
                        <Choose
                          id={`topic-${bot.id}-${topic.id}`}
                          label={topic.name}
                          checked={topicOn}
                          disabled={!topicOn && !atMost(held.topics.size + 1, topicLimit)}
                          onChange={(on) => {
                            change('topics', bot.id, topic.id, on)
                          }}
                        />
                        {topicOn &&
                          topic.fixedItems.map((item) => {
                            const itemOn = held.items.has(item.id)
                            return (
                              <div key={item.id} className="ms-8">
                                <Choose
                                  id={`item-${bot.id}-${item.id}`}
                                  label={t('fixedItem', { label: item.label })}
                                  checked={itemOn}
                                  disabled={!itemOn && !atMost(held.items.size + 1, limits.fixedItemsPerBot)}
                                  onChange={(on) => {
                                    change('items', bot.id, item.id, on)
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
                    <Counter label={t('guests')} used={held.guests.size} limit={limits.guestsPerBot} />
                    {bot.guests.map((guest) => {
                      const guestOn = held.guests.has(guest.userId)
                      return (
                        <Choose
                          key={guest.userId}
                          id={`guest-${bot.id}-${guest.userId}`}
                          label={guest.label}
                          checked={guestOn}
                          disabled={!guestOn && held.guests.size + 1 > limits.guestsPerBot}
                          onChange={(on) => {
                            change('guests', bot.id, guest.userId, on)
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
        <Button type="submit" disabled={form.pending || botCount < 1 || !fits(choice, kept)}>
          <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
        </Button>
      </div>
    </form>
  )
}
