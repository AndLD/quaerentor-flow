'use client'

import { FETCHER_PROBLEM } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'

/** The reasons of the page for a server that is refused, by the key that the API gives as the message. */
const KNOWN_PROBLEMS: readonly string[] = Object.values(FETCHER_PROBLEM)

/** The form that adds a server: its name, the address the main server asks it on, and the address it goes out by. */
export function AddFetchingServerForm({
  pending,
  problem,
  onAdd
}: {
  pending: boolean
  /** The reason that the last try was refused, as the API gave it, or nothing. */
  problem: string | null
  onAdd: (fields: { name: string; address: string; publicAddress: string }) => Promise<boolean>
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage.add')
  const [fields, setFields] = useState({ name: '', address: '', publicAddress: '' })
  const set = (name: keyof typeof fields) => (event: { target: { value: string } }) => {
    setFields((was) => ({ ...was, [name]: event.target.value }))
  }
  const reason =
    problem === null ? undefined : KNOWN_PROBLEMS.includes(problem) ? t(`problems.${problem}`) : t('problems.other')
  return (
    <form
      noValidate
      aria-label={t('formLabel')}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        void onAdd(fields).then((added) => {
          if (added) setFields({ name: '', address: '', publicAddress: '' })
        })
      }}
    >
      <TextField
        name="fetcherName"
        label={t('name')}
        hint={t('nameHint')}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={fields.name}
        onChange={set('name')}
      />
      <TextField
        name="fetcherAddress"
        label={t('address')}
        hint={t('addressHint')}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="url"
        value={fields.address}
        onChange={set('address')}
      />
      <TextField
        name="fetcherPublicAddress"
        label={t('publicAddress')}
        hint={t('publicAddressHint')}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={fields.publicAddress}
        onChange={set('publicAddress')}
      />
      {reason !== undefined && (
        <p role="alert" data-selectable className="text-sm text-destructive">
          {reason}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending || fields.name === '' || fields.address === '' || fields.publicAddress === ''}
      >
        <PendingLabel pending={pending} label={t('submit')} pendingLabel={t('adding')} />
      </Button>
    </form>
  )
}
