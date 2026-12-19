'use client'

import { type Admin, API_ERROR_CODE, findAdminSchema, type Role } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SearchButton } from '@/components/account/search-button'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import type { Failure } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'
import { z } from 'zod'
import { PendingLabel } from '@/components/account/pending-label'

/**
 * The users who hold a role, as the admins' page lists them; a user who holds none is dropped from it. The roles of one are changed in a
 * window of their own, which stays open while its user leaves the list.
 */
export function AdminsPanel({
  admins: read,
  roles
}: {
  admins: readonly Admin[]
  roles: readonly Role[]
}): JSX.Element {
  const t = useTranslations('AdminAdmins')
  const [admins, setAdmins] = useState(read)
  const [opened, setOpened] = useState<Admin | null>(null)
  const keep = (admin: Admin): void => {
    setOpened((current) => (current?.id === admin.id ? admin : current))
    setAdmins((current) => {
      const others = current.filter(({ id }) => id !== admin.id)
      if (admin.roles.length === 0) return others
      return current.some(({ id }) => id === admin.id)
        ? current.map((each) => (each.id === admin.id ? admin : each))
        : [...current, admin]
    })
  }
  const columns: [Column<Admin>, ...Column<Admin>[]] = [
    { key: 'email', heading: t('columns.email'), cell: (admin) => admin.email ?? admin.id },
    { key: 'name', heading: t('columns.name'), cell: (admin) => admin.name ?? '—' },
    {
      key: 'authenticator',
      heading: t('columns.authenticator'),
      cell: (admin) => (admin.authenticator ? t('authenticatorOn') : <NoAuthenticator />)
    },
    // The names of the roles with the button of the window that takes and gives them, at the end of the row
    {
      key: 'roles',
      heading: t('columns.roles'),
      cell: (admin) => <RolesCell admin={admin} onManage={setOpened} />
    }
  ]
  return (
    <div className="grid gap-6">
      <SettingsCard title={t('find')} lead={t('findLead')}>
        <FindAdmin onFound={keep} onManage={setOpened} />
      </SettingsCard>
      <DataTable label={t('table')} columns={columns} rows={admins} rowKey={(admin) => admin.id} />
      {opened !== null && (
        <RolesWindow
          key={opened.id}
          admin={opened}
          roles={roles}
          onChanged={keep}
          onClose={() => {
            setOpened(null)
          }}
        />
      )}
    </div>
  )
}

/** The warning that an admin has no authenticator app yet, so the admin area is closed to them. */
function NoAuthenticator(): JSX.Element {
  const t = useTranslations('AdminAdmins')
  return (
    <p role="note" className="text-sm font-medium text-destructive">
      {t('noAuthenticator')}
    </p>
  )
}

/** What a row says of a user's roles, with the button that opens their window. */
function RolesCell({ admin, onManage }: { admin: Admin; onManage: (admin: Admin) => void }): JSX.Element {
  const t = useTranslations('AdminAdmins')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>{admin.roles.length === 0 ? t('noRoles') : admin.roles.map(({ name }) => name).join(', ')}</span>
      <Button
        variant="outline"
        size="sm"
        aria-label={t('manageFor', { name: admin.email ?? admin.id })}
        onClick={() => {
          onManage(admin)
        }}
      >
        {t('manage')}
      </Button>
    </div>
  )
}

/** The search of a user by email, whose roles then show in the list, or with the button of their window when they hold none. */
function FindAdmin({
  onFound,
  onManage
}: {
  onFound: (admin: Admin) => void
  onManage: (admin: Admin) => void
}): JSX.Element {
  const t = useTranslations('AdminAdmins')
  const [api] = useState(() => createApiClient())
  const [email, setEmail] = useState('')
  const [missing, setMissing] = useState(false)
  const [found, setFound] = useState<Admin | null>(null)
  const form = useApiForm({
    schema: findAdminSchema,
    send: (body) => api.POST('/admin/admins/search', { body }),
    onSuccess: (_body, admin) => {
      setMissing(false)
      setFound(admin)
      if (admin.roles.length > 0) onFound(admin)
    },
    onRefused: (failure: Failure) => {
      setFound(null)
      setMissing(failure === API_ERROR_CODE.NotFound)
      return failure === API_ERROR_CODE.NotFound
    }
  })
  return (
    <div className="grid gap-4">
      <form
        noValidate
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run({ email })
        }}
      >
        <TextField
          action={<SearchButton pending={form.pending} label={t('search')} pendingLabel={t('searching')} />}
          name="email"
          type="email"
          label={t('email')}
          autoComplete="off"
          value={email}
          error={form.invalid.includes('email') ? t('emailError') : missing ? t('notFound') : undefined}
          onChange={(event) => {
            setEmail(event.target.value)
          }}
        />
        <FormFailure failure={form.failure} />
      </form>
      {found !== null && found.roles.length === 0 && (
        <div className="grid gap-2 rounded-md border p-3">
          <p data-selectable className="font-medium">
            {found.email}
          </p>
          {!found.authenticator && <NoAuthenticator />}
          <RolesCell admin={found} onManage={onManage} />
        </div>
      )}
    </div>
  )
}

/**
 * The window of the roles of one user: each held with the way to take it, and the roles they do not hold with the way to give one, or the
 * word that there is none left to give.
 */
function RolesWindow({
  admin,
  roles,
  onChanged,
  onClose
}: {
  admin: Admin
  roles: readonly Role[]
  onChanged: (admin: Admin) => void
  onClose: () => void
}): JSX.Element {
  const t = useTranslations('AdminAdmins')
  const [api] = useState(() => createApiClient())
  const [chosen, setChosen] = useState('')
  const [taking, setTaking] = useState<string | null>(null)
  const free = roles.filter(({ id }) => !admin.roles.some((held) => held.id === id))
  const target = free.some(({ id }) => id === chosen) ? chosen : (free[0]?.id ?? '')

  const give = useApiForm({
    schema: z.object({}),
    send: () =>
      api.PUT('/admin/admins/{userId}/roles/{roleId}', { params: { path: { userId: admin.id, roleId: target } } }),
    onSuccess: (_body, changed) => {
      setChosen('')
      onChanged(changed)
    }
  })

  return (
    <Modal
      title={t('window', { name: admin.email ?? admin.id })}
      closeLabel={t('close')}
      dirty={chosen !== '' || taking !== null}
      onClose={onClose}
    >
      {!admin.authenticator && <NoAuthenticator />}
      {admin.roles.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noRoles')}</p>
      ) : (
        <ul className="grid gap-2">
          {admin.roles.map((role) => (
            <li key={role.id} className="flex flex-wrap items-center justify-between gap-2">
              <span data-selectable className="min-w-0 break-words">
                {role.name}
              </span>
              {taking === role.id ? (
                <TakeRole
                  admin={admin}
                  role={role}
                  onChanged={(changed) => {
                    setTaking(null)
                    onChanged(changed)
                  }}
                  onCancel={() => {
                    setTaking(null)
                  }}
                />
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={t('take', { name: role.name })}
                  onClick={() => {
                    setTaking(role.id)
                  }}
                >
                  {t('takeLabel')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {free.length === 0 ? (
        <p className="text-sm">
          {t('allGiven')}{' '}
          <Link href="/admin/roles" className="font-medium underline underline-offset-4">
            {t('seeRoles')}
          </Link>
        </p>
      ) : (
        <form
          noValidate
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void give.run({})
          }}
        >
          <SelectField
            name="role"
            label={t('give')}
            value={target}
            onChange={(event) => {
              setChosen(event.target.value)
            }}
          >
            {free.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
          {!admin.authenticator && <p className="text-sm text-muted-foreground">{t('giveNote')}</p>}
          <Button type="submit" variant="outline" size="sm" className="w-fit" disabled={give.pending}>
            <PendingLabel pending={give.pending} label={t('giveNow')} pendingLabel={t('saving')} />
          </Button>
          <FormFailure failure={give.failure} />
        </form>
      )}
    </Modal>
  )
}

/** The confirmation of taking a role from a user: it sends nothing until it is asked. */
function TakeRole({
  admin,
  role,
  onChanged,
  onCancel
}: {
  admin: Admin
  role: Admin['roles'][number]
  onChanged: (admin: Admin) => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('AdminAdmins')
  const [api] = useState(() => createApiClient())
  const take = useApiForm({
    schema: z.object({}),
    send: () =>
      api.DELETE('/admin/admins/{userId}/roles/{roleId}', { params: { path: { userId: admin.id, roleId: role.id } } }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  return (
    <span className="grid gap-2">
      <span className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          disabled={take.pending}
          onClick={() => {
            void take.run({})
          }}
        >
          {t('takeNow', { name: role.name })}
        </Button>
        <Button variant="outline" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </span>
      <FormFailure failure={take.failure} />
    </span>
  )
}
