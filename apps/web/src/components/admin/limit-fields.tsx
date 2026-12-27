'use client'

import { GUESTS_PER_BOT, type Limit, SENTENCE_LENGTH, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { TextField } from '@/components/account/text-field'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/** The limits of a user, in the order of their fields. */
export const LIMIT_NAMES = [
  'bots',
  'topicsPerBot',
  'runsPer24Hours',
  'fixedItemsPerBot',
  'retentionDays',
  'dataRequestTestsPerDay',
  'sentenceLength',
  'guestsPerBot'
] as const
export type LimitFieldName = (typeof LIMIT_NAMES)[number]

/** The limits that have no unlimited: a number between their bounds (I-227, task 22.5). */
const BOUNDS: Readonly<Record<string, { readonly min: number; readonly max: number }>> = {
  sentenceLength: SENTENCE_LENGTH,
  guestsPerBot: GUESTS_PER_BOT
}

/** What the fields of the limits hold: a text for the number of each, and whether its box of unlimited is ticked. */
export interface LimitFieldsValue {
  readonly text: Readonly<Record<string, string>>
  readonly unlimited: Readonly<Record<string, boolean>>
}

/** The fields of a form as they stand for the limits that were raised: a number as its text, unlimited as its box, none as nothing. */
export const fieldsOf = (raised: Readonly<Partial<Record<LimitFieldName, Limit | null>>>): LimitFieldsValue => ({
  text: Object.fromEntries(
    LIMIT_NAMES.map((name) => [name, raised[name] === UNLIMITED ? '' : (raised[name]?.toString() ?? '')])
  ),
  unlimited: Object.fromEntries(LIMIT_NAMES.map((name) => [name, raised[name] === UNLIMITED]))
})

/**
 * The text of a field of a limits form as the contract has it: unlimited where its box is ticked, empty is none, digits are a number,
 * anything else is left for the schema to refuse.
 */
const raisedOf = (text: string, unlimited: boolean): number | null | string => {
  if (unlimited) return UNLIMITED
  const trimmed = text.trim()
  if (trimmed === '') return null
  return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed
}

/** The body of the limits that a form's fields hold. */
export const bodyOf = ({ text, unlimited }: LimitFieldsValue): Record<string, number | null | string> =>
  Object.fromEntries(LIMIT_NAMES.map((name) => [name, raisedOf(text[name] ?? '', unlimited[name] === true)]))

/** A field and a box of unlimited for each limit; `now` gives the limit that holds for the user, shown beside the field. */
export function LimitFields({
  value,
  onChange,
  invalid,
  now,
  idPrefix
}: {
  value: LimitFieldsValue
  onChange: (value: LimitFieldsValue) => void
  invalid: readonly string[]
  now?: Readonly<Record<LimitFieldName, Limit>>
  idPrefix: string
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  return (
    <>
      {LIMIT_NAMES.map((name) => (
        <div key={name} className="grid gap-2">
          <TextField
            name={`${idPrefix}${name}`}
            inputMode="numeric"
            label={t(`limit.${name}`)}
            {...(now !== undefined && {
              hint: now[name] === UNLIMITED ? t('limitHintUnlimited') : t('limitHint', { value: now[name] })
            })}
            value={value.text[name] ?? ''}
            disabled={value.unlimited[name] === true}
            error={
              invalid.includes(name)
                ? BOUNDS[name] !== undefined
                  ? t('limitErrorBounded', BOUNDS[name])
                  : t('limitError')
                : undefined
            }
            onChange={(event) => {
              onChange({ ...value, text: { ...value.text, [name]: event.target.value } })
            }}
          />
          {BOUNDS[name] === undefined && (
            <div className="flex items-center gap-2">
              <Checkbox
                id={`${idPrefix}unlimited-${name}`}
                checked={value.unlimited[name] === true}
                aria-label={t('unlimitedOf', { limit: t(`limit.${name}`) })}
                onCheckedChange={(checked) => {
                  onChange({ ...value, unlimited: { ...value.unlimited, [name]: checked === true } })
                }}
              />
              <Label htmlFor={`${idPrefix}unlimited-${name}`}>{t('unlimited')}</Label>
            </div>
          )}
        </div>
      ))}
    </>
  )
}
