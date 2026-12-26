'use client'

import {
  saveUserTagSchema,
  USER_TAG_COLOURS,
  USER_TAG_TITLE_MAX,
  type UserTagColour,
  type UserTagWithUsers
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { UserTagChip } from './user-tag-chip'

const NOTHING = z.object({})

/** The tags by title as the service lists them, whatever the case. */
export const byTitle = (tags: readonly UserTagWithUsers[]): UserTagWithUsers[] =>
  [...tags].sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()) || a.id.localeCompare(b.id))

/** The colour of a tag, chosen by its name from the fixed list: each option is the colour with its name written in it. */
function ColourPicker({
  value,
  invalid,
  onChange
}: {
  value: UserTagColour | ''
  invalid: boolean
  onChange: (colour: UserTagColour) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.tags')
  const group = useId()
  return (
    <fieldset className="grid gap-2" aria-describedby={invalid ? `${group}-error` : undefined}>
      <legend className="mb-1 text-sm font-medium">{t('colour')}</legend>
      <div className="flex flex-wrap gap-2">
        {USER_TAG_COLOURS.map((colour) => (
          <label key={colour} className="cursor-pointer">
            <input
              type="radio"
              name={`${group}-colour`}
              value={colour}
              checked={value === colour}
              className="peer sr-only"
              onChange={() => {
                onChange(colour)
              }}
            />
            <span
              data-tag-colour={colour}
              className="inline-flex min-h-8 items-center rounded-full border border-(--tag-ink) bg-(--tag-fill) px-3 py-1 text-sm font-medium text-(--tag-ink) peer-checked:ring-2 peer-checked:ring-(--tag-ink) peer-checked:ring-offset-2 peer-checked:ring-offset-card peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
            >
              {t(`colours.${colour}`)}
            </span>
          </label>
        ))}
      </div>
      {invalid && (
        <p id={`${group}-error`} className="text-sm text-destructive">
          {t('colourError')}
        </p>
      )}
    </fieldset>
  )
}

/** The form of a tag: its title, which no other tag has in any case, and its colour. */
function TagForm({
  editing,
  onSaved,
  onCancel
}: {
  editing: UserTagWithUsers | null
  onSaved: (tag: UserTagWithUsers) => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.tags')
  const [api] = useState(() => createApiClient())
  const [title, setTitle] = useState(editing?.title ?? '')
  const [colour, setColour] = useState<UserTagColour | ''>(editing?.colour ?? '')
  const form = useApiForm({
    schema: saveUserTagSchema,
    send: (body) =>
      editing === null
        ? api.POST('/admin/user-tags', { body })
        : api.PUT('/admin/user-tags/{tagId}', { params: { path: { tagId: editing.id } }, body }),
    onSuccess: (_body, tag) => {
      onSaved({ ...tag, users: editing?.users ?? 0, reviewRules: editing?.reviewRules ?? 0 })
    }
  })
  return (
    <form
      noValidate
      className="grid gap-4 rounded-md border p-3"
      aria-label={t(editing === null ? 'newForm' : 'editForm')}
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ title, colour })
      }}
    >
      <TextField
        name="tagTitle"
        label={t('fieldTitle')}
        value={title}
        error={form.invalid.includes('title') ? t('titleError', { max: USER_TAG_TITLE_MAX }) : undefined}
        onChange={(event) => {
          setTitle(event.target.value)
        }}
      />
      <ColourPicker value={colour} invalid={form.invalid.includes('colour')} onChange={setColour} />
      {title.trim() !== '' && colour !== '' && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {t('preview')}
          <UserTagChip tag={{ title: title.trim(), colour }} />
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={form.pending} label={t(editing === null ? 'make' : 'save')} pendingLabel={t('saving')} />
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** One tag of the list: its chip and how many users hold it, with the changing and the deleting, which says first how many users lose it. */
function TagRow({
  tag,
  onEdit,
  onDeleted
}: {
  tag: UserTagWithUsers
  onEdit: () => void
  onDeleted: () => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.tags')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const remove = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/user-tags/{tagId}', { params: { path: { tagId: tag.id } } }),
    onSuccess: onDeleted
  })
  return (
    <li className="grid gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <UserTagChip tag={tag} />
        <span className="text-sm text-muted-foreground">{t('holders', { count: tag.users })}</span>
      </div>
      {tag.reviewRules > 0 && (
        <p className="text-sm" data-testid="tag-in-rules">
          {t('inRules', { count: tag.reviewRules })}{' '}
          <Link href="/admin/bots-library" className="font-medium underline underline-offset-4">
            {t('inRulesLink')}
          </Link>
        </p>
      )}
      {confirming && (
        <p role="alert" className="text-sm">
          {t('confirmDeleteText', { title: tag.title, count: tag.users })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" aria-label={t('editOf', { title: tag.title })} onClick={onEdit}>
          {t('edit')}
        </Button>
        <Button
          size="sm"
          variant={confirming ? 'destructive' : 'outline'}
          disabled={remove.pending || tag.reviewRules > 0}
          aria-label={t(confirming ? 'confirmDeleteOf' : 'deleteOf', { title: tag.title })}
          onClick={() => {
            if (confirming) void remove.run({})
            else setConfirming(true)
          }}
        >
          {t(confirming ? 'confirmDelete' : 'delete')}
        </Button>
        {confirming && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setConfirming(false)
            }}
          >
            {t('cancel')}
          </Button>
        )}
      </div>
      <FormFailure failure={remove.failure} />
    </li>
  )
}

/**
 * The tags the admins put on users (task 13.20), one list for the service: made, renamed, recoloured and deleted here, by an admin who may edit
 * users; one who may only read the users sees the list.
 */
export function UserTagsManager({
  tags,
  canManage,
  onChanged
}: {
  tags: readonly UserTagWithUsers[]
  canManage: boolean
  onChanged: (tags: UserTagWithUsers[]) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.tags')
  const [form, setForm] = useState<{ editing: UserTagWithUsers | null } | null>(null)
  return (
    <SettingsCard title={t('title')} lead={t(canManage ? 'lead' : 'leadRead')}>
      {tags.length === 0 && form === null && <p className="text-sm text-muted-foreground">{t('none')}</p>}
      {tags.length > 0 && (
        <ul className="grid gap-3" aria-label={t('list')}>
          {tags.map((tag) =>
            canManage ? (
              <TagRow
                key={tag.id}
                tag={tag}
                onEdit={() => {
                  setForm({ editing: tag })
                }}
                onDeleted={() => {
                  setForm(null)
                  onChanged(tags.filter(({ id }) => id !== tag.id))
                }}
              />
            ) : (
              <li key={tag.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                <UserTagChip tag={tag} />
                <span className="text-sm text-muted-foreground">{t('holders', { count: tag.users })}</span>
                {tag.reviewRules > 0 && (
                  <span className="text-sm text-muted-foreground">{t('inRules', { count: tag.reviewRules })}</span>
                )}
              </li>
            )
          )}
        </ul>
      )}
      {canManage &&
        (form === null ? (
          <Button
            variant="outline"
            onClick={() => {
              setForm({ editing: null })
            }}
          >
            {t('new')}
          </Button>
        ) : (
          <TagForm
            key={form.editing?.id ?? 'new'}
            editing={form.editing}
            onSaved={(saved) => {
              setForm(null)
              onChanged(byTitle([...tags.filter(({ id }) => id !== saved.id), saved]))
            }}
            onCancel={() => {
              setForm(null)
            }}
          />
        ))}
    </SettingsCard>
  )
}
