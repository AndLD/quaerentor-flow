'use client'

import {
  type AdminOutlet,
  type AdminOutletList,
  adminOutletSearchSchema,
  FEED_STATE,
  OUTLET_FEED_FILTER,
  type OutletFeedFilter,
  setOutletFeedSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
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

/** What the admin who reads the page may do: switch an outlet, or choose, take away and search the feed of one. */
export interface OutletRights {
  readonly outlets: boolean
  readonly library: boolean
}

const NOTHING = z.object({})

/** The outlets of the library: a search by domain, which of them by their feed, and each with its state, its use and its feed. */
export function OutletsPanel({
  first,
  rights,
  timeZone
}: {
  first: AdminOutletList
  rights: OutletRights
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminSearch')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  const [feed, setFeed] = useState<OutletFeedFilter>(OUTLET_FEED_FILTER.Any)
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState<{ search?: string | undefined; feed?: OutletFeedFilter | undefined }>({})
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: adminOutletSearchSchema,
    send: (body) => api.POST('/admin/outlets/search', { body }),
    onSuccess: ({ search: asked, feed: kind }, answer) => {
      setSearched({ search: asked, feed: kind })
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: adminOutletSearchSchema,
    send: (body) => api.POST('/admin/outlets/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ outlets: [...current.outlets, ...answer.outlets], next: answer.next }))
    }
  })
  const changed = (outlet: AdminOutlet): void => {
    setList((current) => ({
      ...current,
      outlets: current.outlets.map((known) => (known.id === outlet.id ? outlet : known))
    }))
  }
  const columns: [Column<AdminOutlet>, ...Column<AdminOutlet>[]] = [
    { key: 'domain', heading: t('columns.domain'), address: true, cell: (outlet) => outlet.domain },
    { key: 'state', heading: t('columns.state'), cell: (outlet) => (outlet.on ? t('on') : t('off')) },
    {
      key: 'usage',
      heading: t('columns.usage'),
      cell: (outlet) => (
        <>
          {t('usage', { bots: outlet.bots, found: outlet.foundBy, runs: outlet.keptRuns })}
          {outlet.topics.length > 0 && (
            <span className="block">{t('topics', { names: outlet.topics.join(', ') })}</span>
          )}
        </>
      )
    },
    {
      key: 'feed',
      heading: t('columns.feed'),
      address: true,
      cell: (outlet) => <FeedState outlet={outlet} when={zoned.time} />
    },
    {
      key: 'actions',
      heading: t('columns.actions'),
      actions: true,
      cell: (outlet) => <OutletActions outlet={outlet} rights={rights} onChanged={changed} />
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
          void found.run({ ...(search !== '' && { search }), feed })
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
          name="feed"
          label={t('feedLabel')}
          value={feed}
          onChange={(event) => {
            setFeed(event.target.value as OutletFeedFilter)
          }}
        >
          {Object.values(OUTLET_FEED_FILTER).map((kind) => (
            <option key={kind} value={kind}>
              {t(`feeds.${kind}`)}
            </option>
          ))}
        </SelectField>
        <FormFailure failure={found.failure} />
      </form>
      {list.outlets.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.outlets} rowKey={(outlet) => outlet.id} />
      )}
      <p className="text-sm text-muted-foreground">{t('switchedOffNote')}</p>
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

/** What the library knows of an outlet's feed: its address and how the check found it, or why there is none. */
function FeedState({ outlet, when }: { outlet: AdminOutlet; when: (iso: string) => string }): JSX.Element {
  const t = useTranslations('AdminSearch')
  const { feed, missing, searchedAt } = outlet
  return (
    <>
      {feed === null ? (
        <span>{missing === null ? t('notSearched') : t(`missing.${missing}`)}</span>
      ) : (
        <>
          <span className="block">{feed.address}</span>
          <span className="block">
            {feed.state === FEED_STATE.Dead ? t('feedDead') : feed.checked ? t('feedAnswers') : t('feedUnchecked')}
            {feed.byHand && `, ${t('feedByHand')}`}
          </span>
        </>
      )}
      {searchedAt !== null && <span className="block">{t('searchedAt', { when: when(searchedAt) })}</span>}
    </>
  )
}

/** The switch of an outlet, and what an admin does to its feed: give one, take it away, ask for a search. */
function OutletActions({
  outlet,
  rights,
  onChanged
}: {
  outlet: AdminOutlet
  rights: OutletRights
  onChanged: (outlet: AdminOutlet) => void
}): JSX.Element {
  const t = useTranslations('AdminSearch')
  const [api] = useState(() => createApiClient())
  const [choosing, setChoosing] = useState(false)
  const [address, setAddress] = useState('')
  const [queued, setQueued] = useState(false)
  const path = { params: { path: { outletId: outlet.id } } }
  const switched = useApiForm({
    schema: z.object({ on: z.boolean() }),
    send: (body) => api.PUT('/admin/outlets/{outletId}', { ...path, body }),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })
  const chosen = useApiForm({
    schema: setOutletFeedSchema,
    send: (body) => api.PUT('/admin/outlets/{outletId}/feed', { ...path, body }),
    onSuccess: (_body, answer) => {
      setChoosing(false)
      setAddress('')
      onChanged(answer)
    }
  })
  const removed = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/outlets/{outletId}/feed', path),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })
  const searched = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/admin/outlets/{outletId}/feed/search', path),
    onSuccess: () => {
      setQueued(true)
    }
  })
  const forms = [switched, chosen, removed, searched]
  const busy = forms.some(({ pending }) => pending)
  const dead = outlet.feed?.state === FEED_STATE.Dead
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {rights.outlets && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            aria-label={t(outlet.on ? 'switchOffFor' : 'switchOnFor', { domain: outlet.domain })}
            onClick={() => {
              void switched.run({ on: !outlet.on })
            }}
          >
            <PendingLabel
              pending={switched.pending}
              label={t(outlet.on ? 'switchOff' : 'switchOn')}
              pendingLabel={t('working')}
            />
          </Button>
        )}
        {rights.library && (outlet.feed === null || dead) && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            aria-label={t('searchFeedFor', { domain: outlet.domain })}
            onClick={() => {
              void searched.run({})
            }}
          >
            <PendingLabel pending={searched.pending} label={t('searchFeed')} pendingLabel={t('working')} />
          </Button>
        )}
        {rights.library && !choosing && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            aria-label={t('setFeedFor', { domain: outlet.domain })}
            onClick={() => {
              setChoosing(true)
            }}
          >
            {t('setFeed')}
          </Button>
        )}
        {rights.library && outlet.feed !== null && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            aria-label={t('removeFeedFor', { domain: outlet.domain })}
            onClick={() => {
              void removed.run({})
            }}
          >
            <PendingLabel pending={removed.pending} label={t('removeFeed')} pendingLabel={t('working')} />
          </Button>
        )}
      </div>
      {choosing && (
        <form
          noValidate
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void chosen.run({ address })
          }}
        >
          <TextField
            name={`feed-${outlet.id}`}
            type="url"
            label={t('addressLabel')}
            hint={t('addressHint')}
            autoComplete="off"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value)
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={chosen.pending}>
              <PendingLabel pending={chosen.pending} label={t('saveFeed')} pendingLabel={t('working')} />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setChoosing(false)
              }}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      )}
      {queued && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('queued', { domain: outlet.domain })}
        </p>
      )}
      {forms.map((form, index) => (
        <FormFailure key={index} failure={form.failure} />
      ))}
    </div>
  )
}
