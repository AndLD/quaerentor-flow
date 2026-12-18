'use client'

import { PERMISSIONS, type Permission, type Role, roleInputSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { CheckField } from '@/components/account/check-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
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
  const [editing, setEditing] = useState<string | null>(null)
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
      <ul className="grid gap-4">
        {roles.map((role) => (
          <li key={role.id}>
            <SettingsCard title={role.name} lead={t('holders', { count: role.holders })}>
              {editing === role.id ? (
                <RoleForm
                  role={role}
                  held={held}
                  onSaved={replace}
                  onCancel={() => {
                    setEditing(null)
                  }}
                />
              ) : (
                <>
                  <p className="text-sm break-words text-muted-foreground">
                    {role.permissions.length === 0 ? t('noPermissions') : role.permissions.join(', ')}
                  </p>
                  {role.builtIn && <p className="text-sm">{t('builtIn')}</p>}
                  {canManage && !role.builtIn && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setEditing(role.id)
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
                </>
              )}
            </SettingsCard>
          </li>
        ))}
      </ul>
      {canManage && (
        <SettingsCard title={t('make')} lead={t('makeLead')}>
          <RoleForm role={null} held={held} onSaved={replace} />
        </SettingsCard>
      )}
    </div>
  )
}

/** The form of a role: its name and the permissions of the catalog; those the admin does not hold are shown and cannot be ticked. */
function RoleForm({
  role,
  held,
  onSaved,
  onCancel
}: {
  role: Role | null
  held: readonly Permission[]
  onSaved: (role: Role) => void
  onCancel?: () => void
}): JSX.Element {
  const t = useTranslations('AdminRoles')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState(role?.name ?? '')
  const [chosen, setChosen] = useState<readonly Permission[]>(role?.permissions ?? [])

  const form = useApiForm({
    schema: roleInputSchema,
    send: (body) =>
      role === null
        ? api.POST('/admin/roles', { body })
        : api.PUT('/admin/roles/{roleId}', { params: { path: { roleId: role.id } }, body }),
    onSuccess: (_body, saved) => {
      if (role === null) {
        setName('')
        setChosen([])
      }
      onSaved(saved)
    }
  })

  return (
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
        <div className="grid gap-2 sm:grid-cols-2">
          {PERMISSIONS.map((permission) => (
            <div key={permission} className={held.includes(permission) ? undefined : 'opacity-50'}>
              <CheckField
                label={permission}
                checked={chosen.includes(permission)}
                disabled={!held.includes(permission) && !chosen.includes(permission)}
                onChange={(on) => {
                  setChosen((current) =>
                    on ? [...current, permission] : current.filter((each) => each !== permission)
                  )
                }}
              />
            </div>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={form.pending} label={t(role === null ? 'create' : 'save')} pendingLabel={t('saving')} />
        {onCancel !== undefined && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('cancel')}
          </Button>
        )}
      </div>
      <FormFailure failure={form.failure} />
    </form>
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
