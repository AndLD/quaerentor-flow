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
import { SelectField } from '@/components/account/select-field'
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
  readonly review: boolean
}

const editedOf = ({ id, tags, review }: ReviewRule): EditedRule => ({
  key: id,
  id,
  tagIds: tags.map((tag) => tag.id),
  review
})

const bodyOf = (
  unpaid: boolean,
  paid: boolean,
  rules: readonly EditedRule[],
  basedOn: string | null
): SaveReviewSettings => ({
  basedOn,
  unpaid,
  paid,
  rules: rules.map(({ id, tagIds, review }) => ({ ...(id !== undefined && { id }), tagIds: [...tagIds], review }))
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
  const [unpaid, setUnpaid] = useState(settings.unpaid)
  const [paid, setPaid] = useState(settings.paid)
  const [rules, setRules] = useState<readonly EditedRule[]>(settings.rules.map(editedOf))
  const [done, setDone] = useState(false)
  const form = useApiForm({
    schema: saveReviewSettingsSchema,
    send: (body) => api.PUT('/admin/bots-library/review-settings', { body }),
    onSuccess: (_body, answer) => {
      setSaved(answer)
      setUnpaid(answer.unpaid)
      setPaid(answer.paid)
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
        saved.unpaid,
        saved.paid,
        saved.rules.map((rule) => editedOf(rule)),
        saved.updatedAt
      )
    )
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <p className="text-sm text-muted-foreground">{t('off')}</p>
      <div className="grid gap-2">
        <CheckField
          label={t('unpaid')}
          checked={unpaid}
          disabled={!canManage || form.pending}
          onChange={(on) => {
            edit(() => {
              setUnpaid(on)
            })
          }}
        />
        <CheckField
          label={t('paid')}
          checked={paid}
          disabled={!canManage || form.pending}
          onChange={(on) => {
            edit(() => {
              setPaid(on)
            })
          }}
        />
      </div>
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
                <SelectField
                  name={`rule-${rule.key}`}
                  label={t('rules.valueOf', { number: index + 1 })}
                  value={rule.review ? 'on' : 'off'}
                  disabled={!canManage || form.pending}
                  onChange={(event) => {
                    change(rule.key, { review: event.target.value === 'on' })
                  }}
                >
                  <option value="on">{t('rules.on')}</option>
                  <option value="off">{t('rules.off')}</option>
                </SelectField>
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
                setRules((current) => [...current, { key: `${nextKey}-${String(counter)}`, tagIds: [], review: true }])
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
