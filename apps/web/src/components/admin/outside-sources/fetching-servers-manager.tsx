'use client'

import { API_ERROR_CODE, type FetchingServers } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { AddFetchingServerForm } from './add-fetching-server-form'
import { type Called, called } from './fetching-call'
import {
  bodyOf,
  changed as formChanged,
  differences,
  type Difference,
  type Drafts,
  draftsOf,
  mergeDrafts
} from './fetching-draft'
import { FetchingReadsForm } from './fetching-reads-form'
import { FetchingServerCard, type ServerActions } from './fetching-server-card'

/** A secret that was made, shown this once with the command that starts the server with it. */
interface ShownSecret {
  readonly name: string
  readonly secret: string
  readonly command: string
}

/** Why a save of what the servers read did not happen, for the words under the form. */
type SaveTrouble =
  | {
      readonly kind: 'changed'
      readonly by: readonly Difference[]
      readonly current: FetchingServers
      /** The page already shows the servers as they stand now: the admin's own edits are kept over them. */
      readonly adopted: boolean
    }
  | { readonly kind: 'unread' }
  | { readonly kind: 'failed' }

/**
 * The fetching servers for an admin who changes them (task 28.10): each one with its check, its pause, its secret and its taking away, one form for what every server reads, saved
 * at once, and the form that adds a server, whose secret is shown once. What a call changes holds from the next request of every process, within the seconds they take to read the list.
 */
export function FetchingServersManager({
  initial,
  timeZone
}: {
  initial: FetchingServers
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage')
  const [api] = useState(() => createApiClient())
  const [view, setView] = useState(initial)
  const [drafts, setDraftsState] = useState<Drafts>(() => draftsOf(initial))
  // What the page last showed, which the next answer is compared with to find what another admin changed under the form
  const viewRef = useRef(initial)
  const draftsRef = useRef(drafts)
  const setDrafts = (next: Drafts): void => {
    draftsRef.current = next
    setDraftsState(next)
  }
  const [shown, setShown] = useState<ShownSecret | null>(null)
  const [working, setWorking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [trouble, setTrouble] = useState<SaveTrouble | null>(null)
  const [addProblem, setAddProblem] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  /**
   * Takes the servers of an answer as they stand. An admin's own edits stay over them and nothing else does: what they did not touch is taken from the servers, so that a
   * form never puts back what another admin saved. 'theirs' takes the servers whole; 'action' says so when another admin changed a server that the form edits.
   */
  const adopt = (next: FetchingServers, how: 'action' | 'theirs' | 'mine' = 'action'): void => {
    const previous = viewRef.current
    viewRef.current = next
    setView(next)
    if (how === 'theirs') {
      setDrafts(draftsOf(next))
      return
    }
    const { drafts: kept, clashed } = mergeDrafts(previous, draftsRef.current, next)
    setDrafts(kept)
    if (how === 'action' && clashed) {
      setTrouble({ kind: 'changed', by: differences(previous, next), current: next, adopted: true })
    }
  }

  /**
   * A call of one server: the page is busy meanwhile, and the servers of its answer are taken as they stand. A call that is refused because another admin saved first
   * reads the servers again.
   */
  const act = async <Data,>(
    call: Promise<{ data?: Data; error?: unknown }>,
    serversOf: (data: Data) => FetchingServers
  ): Promise<Called<Data>> => {
    setWorking(true)
    const result = await called(call)
    setWorking(false)
    if (result.ok) adopt(serversOf(result.data))
    else if (
      result.code === API_ERROR_CODE.FetchingChanged ||
      result.code === API_ERROR_CODE.FetchingUnread ||
      result.code === API_ERROR_CODE.FetchingBusy
    ) {
      // What the page showed was out of date: it is read again, so that the question or the number it asks next is the true one
      await reread()
    }
    return result
  }

  const reread = async (): Promise<void> => {
    const fresh = await called(api.GET('/admin/fetching-servers'))
    if (fresh.ok) adopt(fresh.data)
  }

  const actionsOf = (name: string): ServerActions => {
    const path = { params: { path: { name } } }
    return {
      check: (trustNewCertificate) =>
        act(
          api.POST('/admin/fetching-servers/{name}/check', { ...path, body: { trustNewCertificate } }),
          ({ servers }) => servers
        ),
      pause: (paused, confirmed) =>
        act(api.POST('/admin/fetching-servers/{name}/pause', { ...path, body: { paused, confirmed } }), (data) => data),
      newSecret: async () => {
        const result = await act(api.POST('/admin/fetching-servers/{name}/secret', path), ({ servers }) => servers)
        if (result.ok) {
          setCopied(false)
          setShown({ name, secret: result.data.secret, command: result.data.command })
        }
        return result
      },
      remove: (withoutWaiting) =>
        act(api.POST('/admin/fetching-servers/{name}/remove', { ...path, body: { withoutWaiting } }), (data) => data)
    }
  }

  const add = async (fields: { name: string; address: string; publicAddress: string }): Promise<boolean> => {
    setAddProblem(null)
    const result = await act(api.POST('/admin/fetching-servers', { body: fields }), ({ servers }) => servers)
    if (!result.ok) {
      setAddProblem(result.code === API_ERROR_CODE.FetcherRefused ? result.message : 'other')
      return false
    }
    setCopied(false)
    setShown({ name: fields.name.trim(), secret: result.data.secret, command: result.data.command })
    return true
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    setTrouble(null)
    const result = await called(
      api.PUT('/admin/fetching-servers/rules', { body: { readAtVersion: view.version, rules: bodyOf(drafts) } })
    )
    if (result.ok) {
      adopt(result.data, 'theirs')
    } else if (result.code === API_ERROR_CODE.FetchingChanged) {
      const fresh = await called(api.GET('/admin/fetching-servers'))
      setTrouble(
        fresh.ok
          ? { kind: 'changed', by: differences(view, fresh.data), current: fresh.data, adopted: false }
          : { kind: 'failed' }
      )
    } else {
      setTrouble({ kind: result.code === API_ERROR_CODE.FetchingUnread ? 'unread' : 'failed' })
    }
    setSaving(false)
  }

  return (
    <>
      <SettingsCard id="fetching-servers" title={t('serversTitle')} lead={t('serversLead')}>
        {shown !== null && (
          <div
            role="alertdialog"
            aria-label={t('secret.title', { name: shown.name })}
            className="grid gap-3 rounded-xl border-2 border-primary p-4"
          >
            <h3 className="text-base font-semibold">{t('secret.title', { name: shown.name })}</h3>
            <p className="text-sm">{t('secret.once')}</p>
            <dl className="grid gap-2 text-sm">
              <div className="grid gap-1">
                <dt className="font-medium">{t('secret.secret')}</dt>
                <dd data-selectable className="font-mono [overflow-wrap:anywhere]">
                  {shown.secret}
                </dd>
              </div>
              <div className="grid gap-1">
                <dt className="font-medium">{t('secret.command')}</dt>
                <dd>
                  <pre
                    data-selectable
                    className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]"
                  >
                    {shown.command}
                  </pre>
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(shown.command).then(
                    () => {
                      setCopied(true)
                    },
                    () => undefined
                  )
                }}
              >
                {copied ? t('secret.copied') : t('secret.copy')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setShown(null)
                }}
              >
                {t('secret.done')}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">{t('secret.next')}</p>
          </div>
        )}
        <div className="grid gap-4">
          {view.servers.map((server) => (
            <FetchingServerCard
              key={server.name}
              server={server}
              view={view}
              timeZone={timeZone}
              actions={actionsOf(server.name)}
              working={working || saving}
            />
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={working}
          onClick={() => {
            void reread()
          }}
        >
          {t('readAgain')}
        </Button>
        {view.servers.length === 1 && <p className="text-sm text-muted-foreground">{t('onlyMain')}</p>}
      </SettingsCard>
      <SettingsCard title={t('readsTitle')} lead={t('readsLead')}>
        <FetchingReadsForm
          view={view}
          drafts={drafts}
          saving={saving}
          onChange={setDrafts}
          onSave={() => void save()}
          onUndo={() => {
            setDrafts(draftsOf(view))
            setTrouble(null)
          }}
        />
        {trouble?.kind === 'changed' && (
          <div role="alert" className="grid gap-2 rounded-lg border border-destructive/40 p-3">
            <p className="text-sm font-semibold">{t('conflict.title')}</p>
            <ul className="list-disc pl-5 text-sm">
              {trouble.by.length === 0 && <li>{t('conflict.nothingShown')}</li>}
              {trouble.by.map((difference) => (
                <li key={`${difference.kind}-${difference.name}`}>
                  {t(`conflict.${difference.kind}`, { name: difference.name })}
                </li>
              ))}
            </ul>
            <p className="text-sm">{t('conflict.nothingLost')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (!trouble.adopted) adopt(trouble.current, 'mine')
                  setTrouble(null)
                }}
              >
                {t('conflict.keepMine')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  adopt(trouble.current, 'theirs')
                  setTrouble(null)
                }}
              >
                {t('conflict.takeTheirs')}
              </Button>
            </div>
          </div>
        )}
        {trouble?.kind === 'unread' && (
          <p role="alert" data-selectable className="text-sm text-destructive">
            {t('unreadRefused')}
          </p>
        )}
        {trouble?.kind === 'failed' && (
          <p role="alert" data-selectable className="text-sm text-destructive">
            {t('saveFailed')}
          </p>
        )}
        {formChanged(view, drafts) && <p className="text-sm text-muted-foreground">{t('unsaved')}</p>}
      </SettingsCard>
      <SettingsCard title={t('addTitle')} lead={t('addLead')}>
        <AddFetchingServerForm pending={working} problem={addProblem} onAdd={add} />
      </SettingsCard>
    </>
  )
}
