'use client'

import {
  MOST_REVIEW_RULES,
  type ReviewRule,
  type ReviewSettings,
  type SaveReviewSettings,
  saveReviewSettingsSchema
} from '@quaerentor/contracts'
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { UserTagToggle } from './user-tag-chip'

/** A rule as the page edits it: with a key of its own, since a rule that is new has no id yet. */
interface EditedRule {
  readonly key: string
  readonly id?: string
  readonly tagIds: readonly string[]
  /** Whether the first publishing of a bot waits for a review, and whether its updates do. */
  readonly review: boolean
  readonly reviewUpdates: boolean
}

/** The two values of the review that a plan has, as the page edits them: the first publishing, and the updates. */
interface PlanValue {
  readonly first: boolean
  readonly updates: boolean
}

const editedOf = ({ id, tags, review, reviewUpdates }: ReviewRule): EditedRule => ({
  key: id,
  id,
  tagIds: tags.map((tag) => tag.id),
  review,
  reviewUpdates
})

const bodyOf = (
  unpaid: PlanValue,
  paid: PlanValue,
  rules: readonly EditedRule[],
  basedOn: string | null
): SaveReviewSettings => ({
  basedOn,
  unpaid: unpaid.first,
  unpaidUpdates: unpaid.updates,
  paid: paid.first,
  paidUpdates: paid.updates,
  rules: rules.map(({ id, tagIds, review, reviewUpdates }) => ({
    ...(id !== undefined && { id }),
    tagIds: [...tagIds],
    review,
    reviewUpdates
  }))
})

/**
 * The review before a bot is in the bots library (task 25.10): for whom it is on. Off for everyone until an admin turns it on. The value for the
 * users without a paid plan and the one for those with it, and the rules by tags, which stand above them in the admin's order: the first rule whose
 * tags a user holds all decides. A change touches no bot that is public and none that waits. An admin who only reads the page reads it.
 */
export function ReviewSettingsCard({
  settings,
  canManage
}: {
  settings: ReviewSettings
  canManage: boolean
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.review')
  const [api] = useState(() => createApiClient())
  const nextKey = useId()
  const [counter, setCounter] = useState(0)
  const [saved, setSaved] = useState(settings)
  const [unpaid, setUnpaid] = useState<PlanValue>({ first: settings.unpaid, updates: settings.unpaidUpdates })
  const [paid, setPaid] = useState<PlanValue>({ first: settings.paid, updates: settings.paidUpdates })
  const [rules, setRules] = useState<readonly EditedRule[]>(settings.rules.map(editedOf))
  const [done, setDone] = useState(false)
  const form = useApiForm({
    schema: saveReviewSettingsSchema,
    send: (body) => api.PUT('/admin/bots-library/review-settings', { body }),
    onSuccess: (_body, answer) => {
      setSaved(answer)
      setUnpaid({ first: answer.unpaid, updates: answer.unpaidUpdates })
      setPaid({ first: answer.paid, updates: answer.paidUpdates })
      setRules(answer.rules.map(editedOf))
      setDone(true)
    }
  })
  const edit = (change: () => void): void => {
    setDone(false)
    change()
  }
  const change = (key: string, next: Partial<Omit<EditedRule, 'key'>>): void => {
    edit(() => {
      setRules((current) => current.map((rule) => (rule.key === key ? { ...rule, ...next } : rule)))
    })
  }
  const move = (index: number, by: -1 | 1): void => {
    edit(() => {
      setRules((current) => {
        const copy = [...current]
        const [moved] = copy.splice(index, 1)
        if (moved !== undefined) copy.splice(index + by, 0, moved)
        return copy
      })
    })
  }
  const tagsOf = (rule: EditedRule): readonly string[] => rule.tagIds
  const incomplete = rules.some((rule) => tagsOf(rule).length === 0)
  const unchanged =
    JSON.stringify(bodyOf(unpaid, paid, rules, saved.updatedAt)) ===
    JSON.stringify(
      bodyOf(
        { first: saved.unpaid, updates: saved.unpaidUpdates },
        { first: saved.paid, updates: saved.paidUpdates },
        saved.rules.map((rule) => editedOf(rule)),
        saved.updatedAt
      )
    )
  return (
    <SettingsCard title={t('title')} lead={t('lead')} id="review-settings">
      <p className="text-sm text-muted-foreground">{t('off')}</p>
      <div className="grid gap-3">
        <fieldset className="grid gap-2" data-testid="review-unpaid">
          <legend className="text-sm font-medium">{t('unpaid')}</legend>
          <CheckField
            label={t('first')}
            checked={unpaid.first}
            disabled={!canManage || form.pending}
            onChange={(on) => {
              edit(() => {
                setUnpaid((current) => ({ ...current, first: on }))
              })
            }}
          />
          <CheckField
            label={t('updates')}
            checked={unpaid.updates}
            disabled={!canManage || form.pending}
            onChange={(on) => {
              edit(() => {
                setUnpaid((current) => ({ ...current, updates: on }))
              })
            }}
          />
        </fieldset>
        <fieldset className="grid gap-2" data-testid="review-paid">
          <legend className="text-sm font-medium">{t('paid')}</legend>
          <CheckField
            label={t('first')}
            checked={paid.first}
            disabled={!canManage || form.pending}
            onChange={(on) => {
              edit(() => {
                setPaid((current) => ({ ...current, first: on }))
              })
            }}
          />
          <CheckField
            label={t('updates')}
            checked={paid.updates}
            disabled={!canManage || form.pending}
            onChange={(on) => {
              edit(() => {
                setPaid((current) => ({ ...current, updates: on }))
              })
            }}
          />
        </fieldset>
      </div>
      <p className="text-sm text-muted-foreground" data-testid="review-automatic">
        {t('automatic')}
      </p>
      <div className="grid gap-3">
        <h3 className="text-base font-semibold">{t('rules.title')}</h3>
        <p className="text-sm text-muted-foreground">{t('rules.lead')}</p>
        {saved.availableTags.length === 0 && <p className="text-sm text-muted-foreground">{t('rules.noTags')}</p>}
        {rules.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('rules.none')}</p>
        ) : (
          <ol aria-label={t('rules.title')} className="grid gap-3">
            {rules.map((rule, index) => (
              <li key={rule.key} className="grid gap-3 rounded-xl border p-3">
                <p className="text-sm font-medium">{t('rules.number', { number: index + 1 })}</p>
                <div
                  role="group"
                  aria-label={t('rules.tagsOf', { number: index + 1 })}
                  className="flex flex-wrap gap-2"
                >
                  {saved.availableTags.map((tag) => (
                    <UserTagToggle
                      key={tag.id}
                      tag={tag}
                      pressed={rule.tagIds.includes(tag.id)}
                      disabled={!canManage || form.pending}
                      label={t(rule.tagIds.includes(tag.id) ? 'rules.takeOut' : 'rules.putIn', { title: tag.title })}
                      onToggle={() => {
                        change(rule.key, {
                          tagIds: rule.tagIds.includes(tag.id)
                            ? rule.tagIds.filter((id) => id !== tag.id)
                            : [...rule.tagIds, tag.id]
                        })
                      }}
                    />
                  ))}
                </div>
                {rule.tagIds.length === 0 && (
                  <p role="alert" className="text-sm text-destructive">
                    {t('rules.needsTags')}
                  </p>
                )}
                <fieldset className="grid gap-2">
                  <legend className="text-sm text-muted-foreground">{t('rules.valueOf', { number: index + 1 })}</legend>
                  <CheckField
                    label={t('first')}
                    checked={rule.review}
                    disabled={!canManage || form.pending}
                    onChange={(on) => {
                      change(rule.key, { review: on })
                    }}
                  />
                  <CheckField
                    label={t('updates')}
                    checked={rule.reviewUpdates}
                    disabled={!canManage || form.pending}
                    onChange={(on) => {
                      change(rule.key, { reviewUpdates: on })
                    }}
                  />
                </fieldset>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t('rules.up', { number: index + 1 })}
                      disabled={index === 0 || form.pending}
                      onClick={() => {
                        move(index, -1)
                      }}
                    >
                      <ArrowUpIcon aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t('rules.down', { number: index + 1 })}
                      disabled={index === rules.length - 1 || form.pending}
                      onClick={() => {
                        move(index, 1)
                      }}
                    >
                      <ArrowDownIcon aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={form.pending}
                      onClick={() => {
                        edit(() => {
                          setRules((current) => current.filter(({ key }) => key !== rule.key))
                        })
                      }}
                    >
                      <Trash2Icon aria-hidden />
                      {t('rules.remove', { number: index + 1 })}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        {canManage && (
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={form.pending || rules.length >= MOST_REVIEW_RULES || saved.availableTags.length === 0}
            onClick={() => {
              edit(() => {
                setCounter((count) => count + 1)
                setRules((current) => [
                  ...current,
                  { key: `${nextKey}-${String(counter)}`, tagIds: [], review: true, reviewUpdates: false }
                ])
              })
            }}
          >
            {t('rules.add')}
          </Button>
        )}
      </div>
      {canManage && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t('touches')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={form.pending || incomplete || unchanged}
              onClick={() => {
                void form.run(bodyOf(unpaid, paid, rules, saved.updatedAt))
              }}
            >
              <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
            </Button>
            {done && (
              <p role="status" className="text-sm">
                {t('saved')}
              </p>
            )}
          </div>
          <FormFailure failure={form.failure} />
        </div>
      )}
    </SettingsCard>
  )
}
