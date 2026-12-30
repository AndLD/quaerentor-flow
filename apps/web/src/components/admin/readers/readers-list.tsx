'use client'

import {
  type AdminReader,
  type AdminReaderList,
  ADMIN_READER_STATE,
  type ReaderBot,
  type ReaderLanguageCode,
  readerSearchSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { ReaderActions } from './reader-actions'

/** What an admin who reads the list may do beyond reading it. */
export interface ReadersListRights {
  readonly manage: boolean
  /** Whether the admin may read users: the email of an account is shown, found by, and linked to its page only then */
  readonly users: boolean
  /** Whether the admin may open a bot: a bot of a reader is a link to its page only then, its name alone otherwise (I-240) */
  readonly bots: boolean
}

/** A person's name as the page shows it: the nickname with an at sign, else the words that say there is none, and the name beside it. */
function Who({ reader }: { reader: AdminReader }): JSX.Element {
  const t = useTranslations('AdminReaders')
  return (
    <span className="grid gap-0.5">
      <span data-selectable>{reader.nickname === null ? t('noNickname') : `@${reader.nickname}`}</span>
      <span className="text-muted-foreground" data-selectable>
        {reader.name}
      </span>
      {reader.wantsBack && (
        <span className="w-fit rounded-md border border-warning-text/40 px-1.5 text-xs text-warning-text">
          {t('wantsBack')}
        </span>
      )}
    </span>
  )
}

/** The bots of a reader, each a link to its page in the admin area for an admin who may open it, else its name as plain text (I-240). */
function ReaderBots({ bots, linked }: { bots: readonly ReaderBot[]; linked: boolean }): JSX.Element {
  const t = useTranslations('AdminReaders')
  if (bots.length === 0) return <>{t('noBots')}</>
  return (
    <>
      {bots.map((bot, index) => (
        <span key={bot.id}>
          {index > 0 && ', '}
          {linked ? (
            <Link href={`/admin/bots/${bot.id}`} className="underline" data-selectable>
              {bot.name}
            </Link>
          ) : (
            bot.name
          )}
        </span>
      ))}
    </>
  )
}

/** One row's "Manage": the actions open under the button, so that a row stays small. */
function Manage({
  reader,
  bots,
  adminLanguage,
  onChanged,
  onDeleted
}: {
  reader: AdminReader
  bots: readonly ReaderBot[]
  adminLanguage: ReaderLanguageCode
  onChanged: (reader: AdminReader) => void
  onDeleted: (telegramId: string) => void
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [open, setOpen] = useState(false)
  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-label={open ? t('closeManage') : t('manageFor', { name: reader.nickname ?? reader.name })}
        onClick={() => {
          setOpen(!open)
        }}
      >
        {open ? t('closeManage') : t('manage')}
      </Button>
      {open && (
        <ReaderActions
          reader={reader}
          bots={bots}
          adminLanguage={adminLanguage}
          onChange={{ changed: onChanged, deleted: onDeleted }}
        />
      )}
    </div>
  )
}

/**
 * The list of the readers (task 27.3): a search, the filters by account, bot and state, the newest first a page at a time, and what an admin does with
 * each. A person who joined their own chat and pressed Start by no invitation is in it, marked as no reader yet.
 */
export function ReadersList({
  first,
  bots,
  adminLanguage,
  rights,
  timeZone,
  accountId
}: {
  first: AdminReaderList
  bots: readonly ReaderBot[]
  adminLanguage: ReaderLanguageCode
  rights: ReadersListRights
  timeZone: string
  accountId?: string
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [list, setList] = useState(first)
  const [search, setSearch] = useState('')
  const [account, setAccount] = useState('')
  const [botId, setBotId] = useState('')
  const [state, setState] = useState('')
  // The filter the list answers: "show more" asks for the next page of it, not of what is being typed
  const [asked, setAsked] = useState<Record<string, unknown>>(accountId === undefined ? {} : { accountId })
  const [onlyAccount, setOnlyAccount] = useState(accountId)
  const nameOf = (code: ReaderLanguageCode): string => t(`languages.${code}`)
  const found = useApiForm({
    schema: readerSearchSchema,
    send: (body) => api.POST('/admin/readers/search', { body }),
    onSuccess: (body, answer) => {
      setAsked({ ...body })
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: readerSearchSchema,
    send: (body) => api.POST('/admin/readers/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ readers: [...current.readers, ...answer.readers], next: answer.next }))
    }
  })
  const bodyOf = (only: string | undefined): Record<string, unknown> => ({
    ...(search.trim() !== '' && { search }),
    ...(account !== '' && { account }),
    ...(botId !== '' && { botId }),
    ...(state !== '' && { state }),
    ...(only !== undefined && { accountId: only })
  })
  const replace = (reader: AdminReader): void => {
    setList((current) => ({
      ...current,
      readers: current.readers.map((each) => (each.telegramId === reader.telegramId ? reader : each))
    }))
  }
  const remove = (telegramId: string): void => {
    // A person who also joined their own chat stays in the list, as no reader yet
    void found.run(asked)
    setList((current) => ({ ...current, readers: current.readers.filter((each) => each.telegramId !== telegramId) }))
  }
  const columns: [Column<AdminReader>, ...Column<AdminReader>[]] = [
    { key: 'reader', heading: t('columns.reader'), cell: (reader) => <Who reader={reader} /> },
    {
      key: 'language',
      heading: t('columns.language'),
      cell: (reader) =>
        reader.languageOfAccount ? t('accountLanguage', { language: nameOf(reader.language) }) : nameOf(reader.language)
    },
    { key: 'since', heading: t('columns.since'), cell: (reader) => zoned.day(reader.since) },
    {
      key: 'bots',
      heading: t('columns.bots'),
      cell: (reader) => <ReaderBots bots={reader.bots} linked={rights.bots} />
    },
    { key: 'state', heading: t('columns.state'), cell: (reader) => t(`states.${reader.state}`) },
    {
      key: 'account',
      heading: t('columns.account'),
      cell: (reader) =>
        reader.account === null ? (
          t('noAccount')
        ) : rights.users ? (
          <Link href={`/admin/users/${reader.account.id}`} className="underline" data-selectable>
            {reader.account.email ?? t('openAccount')}
          </Link>
        ) : (
          t('openAccount')
        )
    },
    ...(rights.manage
      ? [
          {
            key: 'actions',
            heading: t('columns.actions'),
            actions: true,
            cell: (reader: AdminReader) => (
              <Manage
                reader={reader}
                bots={bots}
                adminLanguage={adminLanguage}
                onChanged={replace}
                onDeleted={remove}
              />
            )
          } satisfies Column<AdminReader>
        ]
      : [])
  ]
  return (
    <SettingsCard title={t('listTitle')} lead={t('listLead')}>
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run(bodyOf(onlyAccount))
        }}
      >
        <TextField
          action={<SearchButton pending={found.pending} label={t('filter')} pendingLabel={t('filtering')} />}
          name="search"
          type="search"
          label={rights.users ? t('searchLabelEmails') : t('searchLabel')}
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField
            name="account"
            label={t('accountLabel')}
            value={account}
            onChange={(event) => {
              setAccount(event.target.value)
            }}
          >
            <option value="">{t('accountAny')}</option>
            <option value="with">{t('accountWith')}</option>
            <option value="without">{t('accountWithout')}</option>
          </SelectField>
          {rights.manage && (
            <SelectField
              name="botId"
              label={t('botLabel')}
              value={botId}
              onChange={(event) => {
                setBotId(event.target.value)
              }}
            >
              <option value="">{t('botAny')}</option>
              {bots.map((bot) => (
                <option key={bot.id} value={bot.id}>
                  {bot.name}
                </option>
              ))}
            </SelectField>
          )}
          <SelectField
            name="state"
            label={t('stateLabel')}
            value={state}
            onChange={(event) => {
              setState(event.target.value)
            }}
          >
            <option value="">{t('stateAny')}</option>
            {Object.values(ADMIN_READER_STATE).map((each) => (
              <option key={each} value={each}>
                {t(`states.${each}`)}
              </option>
            ))}
          </SelectField>
        </div>
        {onlyAccount !== undefined && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted-foreground">{t('filteredBy')}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setOnlyAccount(undefined)
                void found.run(bodyOf(undefined))
              }}
            >
              {t('showAll')}
            </Button>
          </div>
        )}
        <FormFailure failure={found.failure} />
      </form>
      {list.readers.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.readers} rowKey={(reader) => reader.telegramId} />
      )}
      {list.next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ ...asked, after: list.next })
            }}
          >
            <PendingLabel pending={more.pending} label={t('more')} pendingLabel={t('loading')} />
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
    </SettingsCard>
  )
}
