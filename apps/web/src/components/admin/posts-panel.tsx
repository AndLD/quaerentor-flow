'use client'

import {
  type AdminPost,
  type AdminPostList,
  type AdminPostSearch,
  adminPostSearchSchema,
  type AdminPostStatistics,
  DELIVERY_STATE,
  STATISTICS_PERIOD
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { TextField } from '@/components/account/text-field'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** What the admin who reads the page may do with a post. */
export interface PostRights {
  readonly takeDown: boolean
  readonly resend: boolean
}

const NOTHING = z.object({})
const PERIODS = Object.values(STATISTICS_PERIOD)
const COUNTS = ['found', 'taken', 'published', 'rejected', 'deleted'] as const

/** What happened per period, and per channel the posts published to it and deleted from it. */
export function PostStatistics({ statistics }: { statistics: AdminPostStatistics }): JSX.Element {
  const t = useTranslations('AdminPosts')
  const periods: [Column<(typeof COUNTS)[number]>, ...Column<(typeof COUNTS)[number]>[]] = [
    { key: 'count', heading: t('statistics.count'), cell: (count) => t(`statistics.counts.${count}`) },
    ...PERIODS.map((period) => ({
      key: period,
      heading: t(`statistics.periods.${period}`),
      cell: (count: (typeof COUNTS)[number]) => statistics.periods[period][count]
    }))
  ]
  type Channel = AdminPostStatistics['channels'][number]
  const channels: [Column<Channel>, ...Column<Channel>[]] = [
    { key: 'chat', heading: t('statistics.channel'), cell: (channel) => channel.chat },
    ...PERIODS.map((period) => ({
      key: period,
      heading: t(`statistics.periods.${period}`),
      cell: (channel: Channel) => t('statistics.sent', channel[period])
    }))
  ]
  return (
    <section className="grid gap-4" aria-labelledby="statistics">
      <h2 id="statistics" className="text-lg font-semibold">
        {t('statistics.title')}
      </h2>
      <DataTable label={t('statistics.table')} columns={periods} rows={[...COUNTS]} rowKey={(count) => count} />
      {statistics.channels.length > 0 && (
        <DataTable
          label={t('statistics.channels')}
          columns={channels}
          rows={statistics.channels}
          rowKey={(channel) => channel.chat}
        />
      )}
    </section>
  )
}

const IN_CHANNEL: readonly string[] = [DELIVERY_STATE.Delivered, DELIVERY_STATE.Partly]
const MISSING: readonly string[] = [DELIVERY_STATE.Partly, DELIVERY_STATE.Failed]

/** The buttons of one post, each for an admin with its permission; the runner does the work, so the answer is that it was asked. */
function PostActions({ post, rights }: { post: AdminPost; rights: PostRights }): JSX.Element {
  const t = useTranslations('AdminPosts')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const [asked, setAsked] = useState<'takenDown' | 'resent'>()
  // The runner does what is asked only for a post it can act on: one that is in a channel, or that misses a channel
  const canTakeDown = rights.takeDown && post.destinations.some(({ state }) => IN_CHANNEL.includes(state))
  const canResend = rights.resend && post.destinations.some(({ state }) => MISSING.includes(state))
  const params = { params: { path: { botId: post.botId, runId: post.runId } } }
  const takeDown = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/admin/bots/{botId}/runs/{runId}/take-down', params),
    onSuccess: () => {
      setConfirming(false)
      setAsked('takenDown')
    }
  })
  const resend = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/admin/bots/{botId}/runs/{runId}/resend', params),
    onSuccess: () => {
      setAsked('resent')
    }
  })
  return (
    <div className="grid justify-items-start gap-2">
      {canTakeDown && (
        <Button
          variant={confirming ? 'destructive' : 'outline'}
          size="sm"
          disabled={takeDown.pending}
          aria-label={t(confirming ? 'confirmTakeDownOf' : 'takeDownOf', { name: post.botName })}
          onClick={() => {
            if (confirming) void takeDown.run({})
            else setConfirming(true)
          }}
        >
          <PendingLabel
            pending={takeDown.pending}
            label={t(confirming ? 'confirmTakeDown' : 'takeDown')}
            pendingLabel={t('asking')}
          />
        </Button>
      )}
      {canResend && (
        <Button
          variant="outline"
          size="sm"
          disabled={resend.pending}
          aria-label={t('resendOf', { name: post.botName })}
          onClick={() => {
            void resend.run({})
          }}
        >
          <PendingLabel pending={resend.pending} label={t('resend')} pendingLabel={t('asking')} />
        </Button>
      )}
      {asked !== undefined && <p role="status">{t(asked)}</p>}
      <FormFailure failure={takeDown.failure ?? resend.failure} />
    </div>
  )
}

/** The recent posts of all bots: a search, and the list the newest first, a page at a time. */
export function PostsPanel({
  first,
  rights,
  timeZone
}: {
  first: AdminPostList
  rights: PostRights
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminPosts')
  const { time: when } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState('')
  // The search that the list below answers: "show more" asks for the next page of it, not of what is being typed
  const [searched, setSearched] = useState<AdminPostSearch>({})
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: adminPostSearchSchema,
    send: (body) => api.POST('/admin/posts/search', { body }),
    onSuccess: (body, answer) => {
      setSearched(body)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: adminPostSearchSchema,
    send: (body) => api.POST('/admin/posts/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ posts: [...current.posts, ...answer.posts], next: answer.next }))
    }
  })
  const columns: [Column<AdminPost>, ...Column<AdminPost>[]] = [
    {
      key: 'at',
      heading: t('columns.at'),
      cell: (post) => when(post.at)
    },
    { key: 'bot', heading: t('columns.bot'), cell: (post) => post.botName },
    { key: 'owner', heading: t('columns.owner'), cell: (post) => post.ownerEmail ?? '—' },
    {
      key: 'channels',
      heading: t('columns.channels'),
      cell: (post) => (
        <ul className="grid gap-1">
          {post.destinations.map((destination) => (
            <li key={destination.destinationId} className="break-all">
              {destination.chat}: {t(`state.${destination.state}`)}
              {destination.error !== null && <span className="text-destructive"> {destination.error}</span>}
            </li>
          ))}
        </ul>
      )
    },
    ...(rights.takeDown || rights.resend
      ? [
          {
            key: 'actions',
            heading: t('columns.actions'),
            actions: true,
            cell: (post: AdminPost) => <PostActions post={post} rights={rights} />
          }
        ]
      : [])
  ]
  return (
    <section className="grid gap-4" aria-labelledby="posts">
      <h2 id="posts" className="text-lg font-semibold">
        {t('recent')}
      </h2>
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run({ search })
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
        <FormFailure failure={found.failure} />
      </form>
      {list.posts.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={list.posts} rowKey={(post) => post.runId} />
      )}
      {list.next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ ...searched, after: list.next ?? undefined })
            }}
          >
            <PendingLabel pending={more.pending} label={t('more')} pendingLabel={t('loading')} />
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
    </section>
  )
}
