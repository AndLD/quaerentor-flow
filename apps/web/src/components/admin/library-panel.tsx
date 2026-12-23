'use client'

import {
  type AdminLibraryEntry,
  type AdminLibraryList,
  adminLibrarySearchSchema,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_STATE_FILTER,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  type LibraryStateFilter,
  reviewLibraryEntrySchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { LibraryEntryEditor } from './library-entry-editor'

/** What the admin who reads the page may do: approve or reject an entry for the suggestions, or edit it. */
export interface LibraryRights {
  readonly review: boolean
  readonly manage: boolean
}

/** The kind of entry the search leaves open: all of them. */
const ANY_KIND = 'any'

/** The library of sources: a search by address or name, by kind and by state, and each entry with its tags, its use and its feed. */
export function LibraryPanel({
  first,
  rights,
  timeZone
}: {
  first: AdminLibraryList
  rights: LibraryRights
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminLibrary')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<LibraryKind | typeof ANY_KIND>(ANY_KIND)
  // The page opens on the entries that wait for the review, which the first read of the server asked for
  const [state, setState] = useState<LibraryStateFilter>(LIBRARY_STATE_FILTER.Waiting)
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState<{
    search?: string | undefined
    kind?: LibraryKind | undefined
    state?: LibraryStateFilter | undefined
  }>({ state: LIBRARY_STATE_FILTER.Waiting })
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: adminLibrarySearchSchema,
    send: (body) => api.POST('/admin/library/search', { body }),
    onSuccess: ({ search: asked, kind: of, state: filter }, answer) => {
      setSearched({ search: asked, kind: of, state: filter })
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: adminLibrarySearchSchema,
    send: (body) => api.POST('/admin/library/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ entries: [...current.entries, ...answer.entries], next: answer.next }))
    }
  })
  const changed = (entry: AdminLibraryEntry): void => {
    setList((current) => ({
      ...current,
      entries: current.entries.map((known) => (known.id === entry.id ? entry : known))
    }))
  }
  const columns: [Column<AdminLibraryEntry>, ...Column<AdminLibraryEntry>[]] = [
    {
      key: 'address',
      heading: t('columns.address'),
      address: true,
      cell: (entry) => (
        <>
          {entry.address}
          {entry.name !== entry.address && <span className="block text-muted-foreground">{entry.name}</span>}
          <span className="block text-muted-foreground">{t(`kinds.${entry.kind}`)}</span>
        </>
      )
    },
    {
      key: 'state',
      heading: t('columns.state'),
      cell: (entry) => <EntryState entry={entry} when={zoned.time} />
    },
    { key: 'tags', heading: t('columns.tags'), cell: (entry) => <EntryTags entry={entry} /> },
    { key: 'bots', heading: t('columns.bots'), cell: (entry) => entry.bots },
    {
      key: 'actions',
      heading: t('columns.actions'),
      actions: true,
      cell: (entry) => <EntryActions entry={entry} rights={rights} onChanged={changed} />
    }
  ]
  return (
    <div className="grid gap-6">
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run({
            ...(search !== '' && { search }),
            ...(kind !== ANY_KIND && { kind }),
            state
          })
        }}
      >
        <TextField
          action={<SearchButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />}
          name="search"
          type="search"
          label={t('searchLabel')}
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <SelectField
          name="state"
          label={t('stateLabel')}
          value={state}
          onChange={(event) => {
            setState(event.target.value as LibraryStateFilter)
          }}
        >
          {Object.values(LIBRARY_STATE_FILTER).map((filter) => (
            <option key={filter} value={filter}>
              {t(`states.${filter}`)}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="kind"
          label={t('kindLabel')}
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as LibraryKind | typeof ANY_KIND)
          }}
        >
          <option value={ANY_KIND}>{t('kinds.any')}</option>
          {Object.values(LIBRARY_KIND).map((of) => (
            <option key={of} value={of}>
              {t(`kinds.${of}`)}
            </option>
          ))}
        </SelectField>
        <FormFailure failure={found.failure} />
      </form>
      {list.entries.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.entries} rowKey={(entry) => entry.id} />
      )}
      <p className="text-sm text-muted-foreground">{t('suggestedNote')}</p>
      {list.next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ ...searched, after: list.next })
            }}
          >
            <PendingLabel pending={more.pending} label={t('more')} pendingLabel={t('loading')} />
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
    </div>
  )
}

/** What the library holds of an entry's standing: the review's state, whether it is suggested, and for a feed whether the check reads it. */
function EntryState({ entry, when }: { entry: AdminLibraryEntry; when: (iso: string) => string }): JSX.Element {
  const t = useTranslations('AdminLibrary')
  const { feed } = entry
  return (
    <>
      <span className="block">{t(`visibility.${entry.visibility}`)}</span>
      <span className="block">{entry.suggested ? t('suggested') : t('notSuggested')}</span>
      {entry.byUser && <span className="block text-muted-foreground">{t('byUser')}</span>}
      {feed !== null && (
        <span className="block">
          {feed.state === FEED_STATE.Dead
            ? t('feedDead', { checks: feed.failedChecks })
            : feed.checkedAt === null
              ? t('feedUnchecked')
              : t('feedAnswers')}
          {feed.checkedAt !== null && `, ${t('checkedAt', { when: when(feed.checkedAt) })}`}
        </span>
      )}
    </>
  )
}

/** The tags of an entry: its topics, its country, its language and its kind of content, or that it has none yet. */
function EntryTags({ entry }: { entry: AdminLibraryEntry }): JSX.Element {
  const t = useTranslations('AdminLibrary')
  const { tags } = entry
  if (tags === null) return <span>{t('noTags')}</span>
  const parts = [
    tags.topics.length > 0 && t('topics', { names: tags.topics.join(', ') }),
    tags.country !== null && t('country', { name: tags.country }),
    tags.language !== null && t('language', { name: tags.language }),
    tags.content !== null && t('content', { name: tags.content })
  ].filter(Boolean)
  return (
    <>
      {parts.length === 0 ? (
        <span>{t('noTags')}</span>
      ) : (
        parts.map((part) => (
          <span key={String(part)} className="block">
            {part}
          </span>
        ))
      )}
    </>
  )
}

/** The review of an entry, and its edit. */
function EntryActions({
  entry,
  rights,
  onChanged
}: {
  entry: AdminLibraryEntry
  rights: LibraryRights
  onChanged: (entry: AdminLibraryEntry) => void
}): JSX.Element {
  const t = useTranslations('AdminLibrary')
  const [api] = useState(() => createApiClient())
  const [editing, setEditing] = useState(false)
  const path = { params: { path: { entryId: entry.id } } }
  const decided = useApiForm({
    schema: reviewLibraryEntrySchema,
    send: (body) => api.PUT('/admin/library/{entryId}/review', { ...path, body }),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {rights.review && entry.visibility !== LIBRARY_VISIBILITY.Approved && (
          <Button
            variant="outline"
            size="sm"
            disabled={decided.pending}
            aria-label={t('approveOf', { address: entry.address })}
            onClick={() => {
              void decided.run({ approved: true })
            }}
          >
            <PendingLabel pending={decided.pending} label={t('approve')} pendingLabel={t('working')} />
          </Button>
        )}
        {rights.review && entry.visibility !== LIBRARY_VISIBILITY.Rejected && (
          <Button
            variant="outline"
            size="sm"
            disabled={decided.pending}
            aria-label={t('rejectOf', { address: entry.address })}
            onClick={() => {
              void decided.run({ approved: false })
            }}
          >
            <PendingLabel pending={decided.pending} label={t('reject')} pendingLabel={t('working')} />
          </Button>
        )}
        {rights.manage && !editing && (
          <Button
            variant="outline"
            size="sm"
            aria-label={t('editOf', { address: entry.address })}
            onClick={() => {
              setEditing(true)
            }}
          >
            {t('edit')}
          </Button>
        )}
      </div>
      {editing && (
        <LibraryEntryEditor
          entry={entry}
          onSaved={(saved) => {
            setEditing(false)
            onChanged(saved)
          }}
          onCancel={() => {
            setEditing(false)
          }}
        />
      )}
      <FormFailure failure={decided.failure} />
    </div>
  )
}
