'use client'

import {
  API_ERROR_CODE,
  FETCHER_CHECK_RESULT,
  type FetchingServer,
  type FetchingServers,
  type OutsideFetcher
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { type Called } from './fetching-call'
import { unreadIfPaused, unreadIfRemoved } from './fetching-draft'
import { FetcherReads, FetcherState } from './outside-fetchers-card'
import { useSourceName } from './source-name'

/** What a server's actions give back to its card: whether they worked, and the refusal if not. */
export interface ServerActions {
  check: (trustNewCertificate: boolean) => Promise<Called<{ outcome: string; detail: string | null; pinned: boolean }>>
  pause: (paused: boolean, confirmed: boolean) => Promise<Called<unknown>>
  newSecret: () => Promise<Called<unknown>>
  remove: (withoutWaiting: boolean) => Promise<Called<unknown>>
}

type Asked = 'pause' | 'secret' | 'remove'

/** One fetching server: where it is, whether it answers and has passed its check, what it reads, what it did in 24 hours, and what an admin may do to it. */
export function FetchingServerCard({
  server,
  view,
  timeZone,
  actions,
  working
}: {
  server: FetchingServer
  view: FetchingServers
  timeZone: string
  actions: ServerActions
  /** Another call of the page is on its way. */
  working: boolean
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage.server')
  const name = useSourceName()
  const [asked, setAsked] = useState<Asked | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [said, setSaid] = useState<{ text?: string; kind?: 'unread-remove' | 'busy'; certificate?: boolean } | null>(
    null
  )
  const fetcher: OutsideFetcher = {
    name: server.name,
    main: server.main,
    publicAddress: server.publicAddress,
    paused: server.paused,
    answers: server.answers,
    since: server.since,
    reads: server.reads,
    day: server.day
  }
  const naming = (sources: readonly string[]): string => sources.map(name).join(', ')

  const run = async (what: string, work: () => Promise<Called<unknown>>, done: string): Promise<void> => {
    setPending(what)
    setSaid(null)
    const result = await work()
    setPending(null)
    if (result.ok) {
      setAsked(null)
      setSaid({ text: done })
    } else if (result.code === API_ERROR_CODE.FetchingUnread) {
      // The servers were read again: a pause asks its question from what they show now, and a taking away says what it would leave, from the same
      if (what === 'pause') setAsked('pause')
      else setSaid({ kind: 'unread-remove' })
    } else if (result.code === API_ERROR_CODE.FetchingBusy) {
      setSaid({ kind: 'busy' })
    } else {
      setSaid({ text: t('failed') })
    }
  }

  const check = async (trust: boolean): Promise<void> => {
    setPending('check')
    setSaid(null)
    const result = await actions.check(trust)
    setPending(null)
    if (!result.ok) {
      setSaid({ text: t('failed') })
      return
    }
    const { outcome, detail } = result.data
    const known = Object.values(FETCHER_CHECK_RESULT).includes(outcome as never)
    setSaid({
      text: `${known ? t(`check.${outcome}`) : t('failed')}${detail !== null && outcome !== FETCHER_CHECK_RESULT.Ok ? ` (${detail})` : ''}`,
      certificate: outcome === FETCHER_CHECK_RESULT.CertificateChanged
    })
  }

  const unreadWhenPaused = unreadIfPaused(view, server.name)
  const unreadWhenRemoved = unreadIfRemoved(view, server.name)
  // What is told of a refusal is read from the servers as they stand now: they were read again after it
  const saidText =
    said?.kind === 'unread-remove'
      ? unreadWhenRemoved.length > 0
        ? t('unread', { sources: naming(unreadWhenRemoved) })
        : t('failed')
      : said?.kind === 'busy'
        ? server.open > 0
          ? t('busy', { count: server.open })
          : t('failed')
        : said?.text
  const idle = pending === null && !working
  return (
    <section aria-label={server.name} className="grid gap-3 rounded-xl border bg-card p-4">
      <header className="grid gap-1">
        <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{server.main ? t('main') : server.name}</h3>
        {!server.main && (
          <p className="text-sm text-muted-foreground">{server.checked ? t('checked') : t('notChecked')}</p>
        )}
      </header>
      <dl className="grid gap-2 text-sm @sm:grid-cols-2">
        {!server.main && (
          <>
            <Row title={t('address')} value={server.address ?? ''} />
            <Row title={t('publicAddress')} value={server.publicAddress ?? ''} />
          </>
        )}
        <div className="grid gap-1">
          <dt className="font-medium">{t('state')}</dt>
          <dd>
            <FetcherState fetcher={fetcher} timeZone={timeZone} />
            {server.pinned && <span className="block">{t('pinned')}</span>}
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="font-medium">{t('reads')}</dt>
          <dd>
            <FetcherReads rule={server.reads} />
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="font-medium">{t('last24h')}</dt>
          <dd>
            {t('counts', { requests: server.day.requests, refused: server.day.refused, failed: server.day.failed })}
          </dd>
        </div>
        {!server.main && server.paused && (
          <div className="grid gap-1">
            <dt className="font-medium">{t('leftTitle')}</dt>
            <dd>{server.open === 0 ? t('leftNone') : t('left', { count: server.open })}</dd>
          </div>
        )}
      </dl>
      {!server.main && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!idle}
            onClick={() => {
              void check(false)
            }}
          >
            <PendingLabel pending={pending === 'check'} label={t('checkButton')} pendingLabel={t('checking')} />
          </Button>
          {server.paused ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!idle}
              onClick={() => {
                void run('resume', () => actions.pause(false, false), t('resumed'))
              }}
            >
              {t('resume')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!idle}
              onClick={() => {
                if (unreadWhenPaused.length > 0) setAsked('pause')
                else void run('pause', () => actions.pause(true, false), t('paused'))
              }}
            >
              {t('pause')}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!idle}
            onClick={() => {
              setAsked('secret')
            }}
          >
            {t('newSecret')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!idle}
            onClick={() => {
              setAsked('remove')
            }}
          >
            {t('remove')}
          </Button>
        </div>
      )}
      {asked === 'pause' && (
        <Ask
          text={t('askPause', { sources: naming(unreadWhenPaused) })}
          yes={t('pauseAnyway')}
          disabled={!idle}
          onYes={() => void run('pause', () => actions.pause(true, true), t('paused'))}
          onNo={() => {
            setAsked(null)
          }}
        />
      )}
      {asked === 'secret' && (
        <Ask
          text={t('askSecret')}
          yes={t('giveSecret')}
          disabled={!idle}
          onYes={() => void run('secret', actions.newSecret, t('secretGiven'))}
          onNo={() => {
            setAsked(null)
          }}
        />
      )}
      {asked === 'remove' && (
        <Ask
          text={server.open > 0 ? t('askRemoveBusy', { count: server.open }) : t('askRemove')}
          yes={server.open > 0 ? t('removeWithout') : t('removeYes')}
          disabled={!idle}
          onYes={() => void run('remove', () => actions.remove(server.open > 0), t('removed'))}
          onNo={() => {
            setAsked(null)
          }}
        />
      )}
      {said !== null && (
        <div className="grid gap-2" role="status">
          <p data-selectable className="text-sm">
            {saidText}
          </p>
          {said.certificate === true && (
            <Button type="button" variant="outline" size="sm" disabled={!idle} onClick={() => void check(true)}>
              {t('trustNew')}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

function Row({ title, value }: { title: string; value: string }): JSX.Element {
  return (
    <div className="grid gap-1">
      <dt className="font-medium">{title}</dt>
      <dd data-selectable className="[overflow-wrap:anywhere]">
        {value}
      </dd>
    </div>
  )
}

/** A question that a change asks before it is made, with the words of what would come of it. */
function Ask({
  text,
  yes,
  disabled,
  onYes,
  onNo
}: {
  text: string
  yes: string
  disabled: boolean
  onYes: () => void
  onNo: () => void
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.manage.server')
  return (
    <div role="alertdialog" aria-label={text} className="grid gap-2 rounded-lg border border-destructive/40 p-3">
      <p className="text-sm">{text}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" size="sm" disabled={disabled} onClick={onYes}>
          {yes}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onNo}>
          {t('cancel')}
        </Button>
      </div>
    </div>
  )
}
