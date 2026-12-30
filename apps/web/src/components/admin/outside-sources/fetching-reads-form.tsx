'use client'

import { type FetchingServers, MAIN_FETCHER } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId } from 'react'
import { CheckField } from '@/components/account/check-field'
import { PendingLabel } from '@/components/account/pending-label'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import {
  changed,
  type Draft,
  type Drafts,
  mainStopped,
  readBy,
  readingTable,
  unreadAfter,
  withMainStopped
} from './fetching-draft'
import { useSourceName } from './source-name'

const MODES = ['all', 'only', 'except'] as const

/**
 * What each server reads, in one form for all of them, the main one too, saved at once: for each server everything, only the sources named, or everything except those named. Beside it
 * is who reads each source now and after the save, which the save is refused without: a source with no server fails its requests.
 */
export function FetchingReadsForm({
  view,
  drafts,
  saving,
  onChange,
  onSave,
  onUndo
}: {
  view: FetchingServers
  drafts: Drafts
  saving: boolean
  onChange: (drafts: Drafts) => void
  onSave: () => void
  onUndo: () => void
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage.reads')
  const name = useSourceName()
  const table = readingTable(view, drafts)
  const unread = unreadAfter(view, drafts)
  const edited = changed(view, drafts)
  const columns: [Column<(typeof table)[number]>, ...Column<(typeof table)[number]>[]] = [
    { key: 'source', heading: t('columns.source'), cell: (row) => name(row.source) },
    { key: 'now', heading: t('columns.now'), cell: (row) => <Readers names={row.now} /> },
    {
      key: 'after',
      heading: t('columns.after'),
      cell: (row) => (
        <span className={row.after.join() === row.now.join() ? undefined : 'font-semibold'}>
          <Readers names={row.after} />
          {row.after.join() !== row.now.join() && <span className="sr-only"> {t('changed')}</span>}
        </span>
      )
    }
  ]
  const set = (server: string, draft: Draft): void => {
    onChange({ ...drafts, [server]: draft })
  }

  return (
    <form
      noValidate
      aria-label={t('formLabel')}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <div className="grid gap-4">
        {view.servers.map((server) => {
          const draft = drafts[server.name]
          return (
            <fieldset key={server.name} className="grid gap-2 rounded-xl border p-4">
              <legend className="px-1 text-sm font-semibold [overflow-wrap:anywhere]">
                {server.main ? t('mainServer') : server.name}
              </legend>
              {draft === undefined ? (
                <p className="text-sm text-muted-foreground">{t('checkFirst')}</p>
              ) : (
                <ServerReads
                  server={server.name}
                  draft={draft}
                  sources={view.sources}
                  drafts={drafts}
                  onDraft={(next) => {
                    set(server.name, next)
                  }}
                  onMain={(next) => {
                    onChange({ ...drafts, [MAIN_FETCHER]: next })
                  }}
                />
              )}
            </fieldset>
          )
        })}
      </div>
      <section aria-label={t('tableLabel')} className="grid gap-2">
        <h3 className="text-sm font-semibold">{t('tableTitle')}</h3>
        <DataTable label={t('tableLabel')} columns={columns} rows={table} rowKey={(row) => row.source} />
      </section>
      {unread.length > 0 && (
        <p role="alert" data-selectable className="text-sm text-destructive">
          {t('nobody', { sources: unread.map(name).join(', ') })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving || !edited || unread.length > 0}>
          <PendingLabel pending={saving} label={t('save')} pendingLabel={t('saving')} />
        </Button>
        <Button type="button" variant="outline" disabled={saving || !edited} onClick={onUndo}>
          {t('undo')}
        </Button>
      </div>
    </form>
  )
}

/** The names of the servers that read a source, the main one in the words of the page. */
function Readers({ names }: { names: readonly string[] }): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage.reads')
  if (names.length === 0) return <strong className="text-destructive">{t('nobodyReads')}</strong>
  return <>{names.map((each) => (each === MAIN_FETCHER ? t('mainServer') : each)).join(', ')}</>
}

/** The three ways a server may read, and the sources that two of them name. */
function ServerReads({
  server,
  draft,
  sources,
  drafts,
  onDraft,
  onMain
}: {
  server: string
  draft: Draft
  sources: readonly string[]
  drafts: Drafts
  onDraft: (draft: Draft) => void
  onMain: (draft: Draft) => void
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage.reads')
  const name = useSourceName()
  const group = useId()
  const main = server === MAIN_FETCHER
  const named = readBy(draft, sources)
  return (
    <div className="grid gap-2">
      <div role="radiogroup" aria-label={t('how')} className="grid gap-1">
        {MODES.map((mode) => (
          <label key={mode} className="flex min-h-6 items-center gap-2 text-sm">
            <input
              type="radio"
              name={`${group}-reads`}
              className="size-4 accent-primary"
              checked={draft.mode === mode}
              onChange={() => {
                onDraft({ mode, sources: mode === 'all' ? [] : draft.sources })
              }}
            />
            {t(`mode.${mode}`)}
          </label>
        ))}
      </div>
      {draft.mode !== 'all' && (
        <div role="group" aria-label={t('which')} className="grid gap-1 pl-2">
          {sources.map((source) => (
            <CheckField
              key={source}
              label={name(source)}
              checked={draft.sources.includes(source)}
              onChange={(checked) => {
                onDraft({
                  mode: draft.mode,
                  sources: checked ? [...draft.sources, source] : draft.sources.filter((each) => each !== source)
                })
              }}
            />
          ))}
        </div>
      )}
      {draft.mode === 'all' && !main && <p className="text-sm text-muted-foreground">{t('allWarning')}</p>}
      {!main && draft.mode === 'only' && named.length > 0 && (
        <CheckField
          label={t('stopOnMain')}
          checked={mainStopped(drafts, server, sources)}
          onChange={(stop) => {
            const mainDraft = drafts[MAIN_FETCHER]
            if (mainDraft !== undefined) onMain(withMainStopped(mainDraft, named, stop))
          }}
        />
      )}
    </div>
  )
}
