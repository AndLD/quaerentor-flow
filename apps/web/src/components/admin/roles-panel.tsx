'use client'

import {
  PERMISSION_SECTIONS,
  PERMISSIONS,
  type Permission,
  type PermissionSection,
  type Role,
  roleInputSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { CheckField } from '@/components/account/check-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { cn } from '@/lib/utils'
import { z } from 'zod'

interface RolesPanelProps {
  readonly roles: readonly Role[]
  /** What the admin holds themself: a role gives only what its maker holds. */
  readonly held: readonly Permission[]
  /** Whether the admin may make, change and delete roles (`roles.manage`); another sees them only. */
  readonly canManage: boolean
}

/** The page of the roles: each role with its permissions and holders, and for who may, the making, the change and the deletion of one. */
export function RolesPanel({ roles: read, held, canManage }: RolesPanelProps): JSX.Element {
  const t = useTranslations('AdminRoles')
  const [roles, setRoles] = useState(read)
  // The role whose form is open in the window: a new one while it names none
  const [editing, setEditing] = useState<{ readonly role: Role | null } | null>(null)
  const replace = (role: Role): void => {
    setRoles((current) =>
      current.some(({ id }) => id === role.id)
        ? current.map((each) => (each.id === role.id ? role : each))
        : [...current, role]
    )
    setEditing(null)
  }
  return (
    <div className="grid gap-6">
      {canManage && (
        <Button
          className="justify-self-start"
          onClick={() => {
            setEditing({ role: null })
          }}
        >
          {t('make')}
        </Button>
      )}
      <ul className="grid gap-4">
        {roles.map((role) => (
          <li key={role.id}>
            <SettingsCard selectable title={role.name} lead={t('holders', { count: role.holders })}>
              <RolePermissions permissions={role.permissions} />
              {role.builtIn && <p className="text-sm">{t('builtIn')}</p>}
              {canManage && !role.builtIn && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditing({ role })
                    }}
                  >
                    {t('edit')}
                  </Button>
                  <DeleteRole
                    role={role}
                    onDeleted={() => {
                      setRoles((current) => current.filter(({ id }) => id !== role.id))
                    }}
                  />
                </div>
              )}
            </SettingsCard>
          </li>
        ))}
      </ul>
      {editing !== null && (
        <RoleWindow
          role={editing.role}
          held={held}
          onSaved={replace}
          onClose={() => {
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

/** What a role gives, by the sections of the form; a section it gives nothing of is not listed. */
function RolePermissions({ permissions }: { permissions: readonly Permission[] }): JSX.Element {
  const t = useTranslations('AdminRoles')
  if (permissions.length === 0) return <p className="text-sm text-muted-foreground">{t('noPermissions')}</p>
  const given = PERMISSION_SECTIONS.map((each) => ({
    section: each.section,
    permissions: each.permissions.filter((permission) => permissions.includes(permission))
  })).filter((each) => each.permissions.length > 0)
  return (
    <dl className="grid gap-2 text-sm">
      {given.map((each) => (
        <div key={each.section}>
          <dt className="font-medium">{t(`section.${each.section}`)}</dt>
          <dd className="break-words text-muted-foreground">{each.permissions.join(', ')}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * One section of the form: its own box over the boxes of its permissions. The box of the section is ticked when all of them are and in
 * between when some are, and it ticks or clears only those the admin holds: the others stay as they are.
 */
function SectionField({
  section,
  permissions,
  held,
  chosen,
  onChange
}: {
  section: PermissionSection
  permissions: readonly Permission[]
  held: readonly Permission[]
  chosen: readonly Permission[]
  onChange: (permissions: readonly Permission[], on: boolean) => void
}): JSX.Element {
  const t = useTranslations('AdminRoles')
  const name = t(`section.${section}`)
  const own = permissions.filter((permission) => held.includes(permission))
  // Where the admin holds only a part, the box can say "mixed" before and after a press: what they hold of it is told beside it
  const partId = useId()
  const part = own.length > 0 && own.length < permissions.length
  const ownTicked = own.filter((permission) => chosen.includes(permission)).length
  const ticked = permissions.filter((permission) => chosen.includes(permission)).length
  return (
    <div role="group" aria-label={name} className="grid gap-2 border-t pt-3">
      <div className={cn('font-medium', own.length === 0 && NOT_HELD)}>
        <CheckField
          label={name}
          checked={ticked === permissions.length ? true : ticked === 0 ? false : 'indeterminate'}
          disabled={own.length === 0}
          describedBy={part ? partId : undefined}
          onChange={() => {
            // Ticks what the admin may give, and clears it once all of that is ticked
            onChange(own, !own.every((permission) => chosen.includes(permission)))
          }}
        />
        {part && (
          <span id={partId} className="sr-only">
            {t('ownTicked', { ticked: ownTicked, total: own.length })}
          </span>
        )}
      </div>
      <div className="grid gap-2 pl-6 sm:grid-cols-2">
        {permissions.map((permission) => (
          <div key={permission} className={held.includes(permission) ? undefined : NOT_HELD}>
            <CheckField
              label={permission}
              checked={chosen.includes(permission)}
              disabled={!held.includes(permission) && !chosen.includes(permission)}
              onChange={(on) => {
                onChange([permission], on)
              }}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

/** A permission the admin does not hold is dimmed once: its disabled box would else be dimmed twice, and be lost on a dark page. */
const NOT_HELD = 'opacity-60 [&_button:disabled]:opacity-100'

/**
 * The window of the form of a role, new or changed: its name and the permissions of the catalog; those the admin does not hold are shown and
 * cannot be ticked. A refused save keeps it open with what was typed.
 */
function RoleWindow({
  role,
  held,
  onSaved,
  onClose
}: {
  role: Role | null
  held: readonly Permission[]
  onSaved: (role: Role) => void
  onClose: () => void
}): JSX.Element {
  const t = useTranslations('AdminRoles')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState(role?.name ?? '')
  const [chosen, setChosen] = useState<readonly Permission[]>(role?.permissions ?? [])

  const tick = (permissions: readonly Permission[], on: boolean): void => {
    setChosen((current) => {
      const others = current.filter((permission) => !permissions.includes(permission))
      return on ? [...others, ...permissions] : others
    })
  }

  const form = useApiForm({
    schema: roleInputSchema,
    send: (body) =>
      role === null
        ? api.POST('/admin/roles', { body })
        : api.PUT('/admin/roles/{roleId}', { params: { path: { roleId: role.id } }, body }),
    onSuccess: (_body, saved) => {
      onSaved(saved)
    }
  })

  const before = role?.permissions ?? []
  const dirty =
    name !== (role?.name ?? '') ||
    chosen.length !== before.length ||
    chosen.some((permission) => !before.includes(permission))

  return (
    <Modal
      title={role === null ? t('make') : t('change', { name: role.name })}
      closeLabel={t('close')}
      dirty={dirty}
      onClose={onClose}
      className="max-w-2xl"
    >
      <p className="text-sm text-muted-foreground">{t('makeLead')}</p>
      <form
        noValidate
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run({ name, permissions: PERMISSIONS.filter((permission) => chosen.includes(permission)) })
        }}
      >
        <TextField
          name="name"
          label={t('name')}
          autoComplete="off"
          value={name}
          error={form.invalid.includes('name') ? t('nameError') : undefined}
          onChange={(event) => {
            setName(event.target.value)
          }}
        />
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">{t('permissions')}</legend>
          {PERMISSION_SECTIONS.map((each) => (
            <SectionField
              key={each.section}
              section={each.section}
              permissions={each.permissions}
              held={held}
              chosen={chosen}
              onChange={tick}
            />
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <SubmitButton
            pending={form.pending}
            label={t(role === null ? 'create' : 'save')}
            pendingLabel={t('saving')}
          />
          <Button type="button" variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
        <FormFailure failure={form.failure} />
      </form>
    </Modal>
  )
}

/** The deletion of a role, which asks to be confirmed before it sends anything. */
function DeleteRole({ role, onDeleted }: { role: Role; onDeleted: () => void }): JSX.Element {
  const t = useTranslations('AdminRoles')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/roles/{roleId}', { params: { path: { roleId: role.id } } }),
    onSuccess: onDeleted
  })
  if (!confirming) {
    return (
      <Button
        variant="outline"
        onClick={() => {
          setConfirming(true)
        }}
      >
        {t('delete')}
      </Button>
    )
  }
  return (
    <form
      noValidate
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({})
      }}
    >
      <p className="text-sm">{t('confirmDelete', { name: role.name, count: role.holders })}</p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={form.pending} label={t('deleteNow')} pendingLabel={t('saving')} />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setConfirming(false)
          }}
        >
          {t('cancel')}
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </form>
  )
}
