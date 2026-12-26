'use client'

import {
  ADMIN_BOTS_LIBRARY_SHOW,
  ADMIN_BOTS_LIBRARY_SORT,
  ADMIN_LIBRARY_STATE,
  type AdminBotReview,
  type AdminBotsLibraryList,
  type AdminBotsLibraryShow,
  type AdminBotsLibrarySort,
  type AdminLibraryBot,
  adminBotsLibrarySearchSchema,
  approveLibraryBotSchema,
  BOT_REVIEW_STATE,
  HIGHEST_LIBRARY_PLACE,
  libraryPlaceSchema,
  libraryReasonSchema,
  rejectLibraryBotSchema,
  LONGEST_BOTS_LIBRARY_SEARCH,
  LONGEST_LIBRARY_REASON,
  MAX_TAG_LENGTH
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { LibraryBotPreview } from '@/components/admin/library-bot-preview'
import { LibraryDifferences } from '@/components/bots/library/library-differences'
import { ReasonAction } from '@/components/admin/reason-action'
import { UserTagChips } from '@/components/admin/user-tag-chip'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { refreshLandingBots } from '@/lib/bots-library/refresh-landing-bots'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** What the admin who reads the page may do: the permissions of the page that change something. */
export interface BotsLibraryRights {
  readonly manage: boolean
}

const NOTHING = z.object({})

/** The place of a bot among the promoted, or on the landing page: a number to set, and a button that takes the place away. */
function PlaceControl({
  kind,
  botId,
  order,
  onChanged
}: {
  kind: 'promotion' | 'landing'
  botId: string
  order: number | null
  onChanged: (bot: AdminLibraryBot) => void
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary')
  const [api] = useState(() => createApiClient())
  const [place, setPlace] = useState(order === null ? '' : String(order))
  const path = { params: { path: { botId } } }
  const set = useApiForm({
    schema: libraryPlaceSchema,
    send: (body) =>
      kind === 'promotion'
        ? api.PUT('/admin/bots-library/{botId}/promotion', { ...path, body })
        : api.PUT('/admin/bots-library/{botId}/landing', { ...path, body }),
    onSuccess: (_body, bot) => {
      onChanged(bot)
    }
  })
  const take = useApiForm({
    schema: NOTHING,
    send: () =>
      kind === 'promotion'
        ? api.DELETE('/admin/bots-library/{botId}/promotion', path)
        : api.DELETE('/admin/bots-library/{botId}/landing', path),
    onSuccess: (_body, bot) => {
      setPlace('')
      onChanged(bot)
    }
  })
  return (
    <form
      noValidate
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void set.run({ order: Number(place) })
      }}
    >
      <TextField
        name={`${kind}-${botId}`}
        type="number"
        inputMode="numeric"
        min={1}
        max={HIGHEST_LIBRARY_PLACE}
        label={t(`${kind}.label`)}
        hint={t(`${kind}.hint`)}
        {...(set.invalid.length > 0 && { error: t('placeInvalid', { highest: HIGHEST_LIBRARY_PLACE }) })}
        value={place}
        onChange={(event) => {
          setPlace(event.target.value)
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={set.pending || place === ''}>
          <PendingLabel
            pending={set.pending}
            label={order === null ? t(`${kind}.set`) : t(`${kind}.change`)}
            pendingLabel={t('saving')}
          />
        </Button>
        {order !== null && (
          <Button
            type="button"
            variant="outline"
            disabled={take.pending}
            onClick={() => {
              void take.run({})
            }}
          >
            <PendingLabel pending={take.pending} label={t(`${kind}.take`)} pendingLabel={t('saving')} />
          </Button>
        )}
      </div>
      <FormFailure failure={set.failure ?? take.failure} />
    </form>
  )
}

/** What an admin does to one bot: blocks it with a reason or ends the block, and sets its places among the promoted and on the landing page. */
function BotActions({
  bot,
  onChanged
}: {
  bot: AdminLibraryBot
  onChanged: (bot: AdminLibraryBot) => void
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary')
  const [api] = useState(() => createApiClient())
  const path = { params: { path: { botId: bot.botId } } }
  const blocked = bot.state === ADMIN_LIBRARY_STATE.Blocked
  const block = useApiForm({
    schema: libraryReasonSchema,
    send: (body) => api.PUT('/admin/bots-library/{botId}/block', { ...path, body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  const unblock = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/bots-library/{botId}/block', path),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  const approve = useApiForm({
    schema: approveLibraryBotSchema,
    // The approval says which snapshot the bot was read by and when it was last decided on, so that a snapshot or a decision made since is read again and not decided on unread
    send: (body) => api.POST('/admin/bots-library/{botId}/approve', { ...path, body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  const reject = useApiForm({
    schema: rejectLibraryBotSchema,
    send: (body) => api.POST('/admin/bots-library/{botId}/reject', { ...path, body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  const { review } = bot
  // A publishing that no admin read, or an update that waits while the snapshot that is public stays public (I-199)
  const waiting = review.state !== BOT_REVIEW_STATE.Rejected && review.waitingAt !== null
  const rejected = review.state === BOT_REVIEW_STATE.Rejected
  // A bot is marked when its user changed it after an admin approved it, gave it a place or looked at it (I-208)
  const looking = review.changedSinceApproval
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {(waiting || rejected || looking) && (
        <div className="grid content-start gap-2 sm:col-span-2 lg:col-span-3" data-testid="review-acts">
          {waiting && <p className="text-sm font-medium">{t('review.decide')}</p>}
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmedAction
              label={t(looking ? 'review.looked' : 'review.approve')}
              question={t(looking ? 'review.confirmLooked' : 'review.confirmApprove', { name: bot.name })}
              confirmLabel={t(looking ? 'review.lookedNow' : 'review.approveNow')}
              pending={approve.pending}
              failure={approve.failure}
              onConfirm={() => {
                void approve.run({ snapshotId: bot.snapshotId, decidedAt: bot.review.decidedAt })
              }}
            />
            {waiting && (
              <ReasonAction
                name={`reject-${bot.botId}`}
                label={t('review.reject')}
                question={t('review.confirmReject', { name: bot.name })}
                fieldLabel={t('reasonLabel')}
                hint={t('review.rejectHint')}
                confirmLabel={t('review.rejectNow')}
                longest={LONGEST_LIBRARY_REASON}
                pending={reject.pending}
                failure={reject.failure}
                onConfirm={(reason) => {
                  void reject.run({ reason, snapshotId: bot.snapshotId, decidedAt: bot.review.decidedAt })
                }}
              />
            )}
          </div>
        </div>
      )}
      <div className="grid content-start gap-2">
        {blocked ? (
          <ConfirmedAction
            label={t('unblock')}
            question={t('confirmUnblock', { name: bot.name })}
            confirmLabel={t('unblockNow')}
            pending={unblock.pending}
            failure={unblock.failure}
            onConfirm={() => {
              void unblock.run({})
            }}
          />
        ) : (
          <ReasonAction
            name={`block-${bot.botId}`}
            label={t('block')}
            question={t('confirmBlock', { name: bot.name })}
            fieldLabel={t('reasonLabel')}
            hint={t('reasonHint')}
            confirmLabel={t('blockNow')}
            longest={LONGEST_LIBRARY_REASON}
            pending={block.pending}
            failure={block.failure}
            onConfirm={(reason) => {
              void block.run({ reason })
            }}
          />
        )}
      </div>
      {/* Keyed by the place, so that a place that another admin changed shows in the field after the next search */}
      <PlaceControl
        key={`promotion-${String(bot.promotedOrder)}`}
        kind="promotion"
        botId={bot.botId}
        order={bot.promotedOrder}
        onChanged={onChanged}
      />
      <PlaceControl
        key={`landing-${String(bot.landingOrder)}`}
        kind="landing"
        botId={bot.botId}
        order={bot.landingOrder}
        onChanged={onChanged}
      />
    </div>
  )
}

/** What the admins read of the review of a bot: where it stands, which rule asked for it, and whether it was changed since the approval. */
function ReviewLine({ review, when }: { review: AdminBotReview; when: (iso: string) => string }): JSX.Element | null {
  const t = useTranslations('AdminBotsLibrary.review')
  if (review.state === BOT_REVIEW_STATE.None && review.waitingAt === null && !review.changedSinceApproval) return null
  return (
    <div className="grid gap-1 text-sm" data-testid="review-line">
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <span className="font-medium">{t(`state.${review.state}`)}</span>
        {review.askedAt !== null && <span>{t('askedAt', { date: when(review.askedAt) })}</span>}
        {review.decidedAt !== null && review.state !== BOT_REVIEW_STATE.Waiting && (
          <span>{t('decidedAt', { date: when(review.decidedAt) })}</span>
        )}
      </p>
      {review.basis !== null && (
        <div className="grid gap-1">
          <p>{t(`basis.${review.basis}`)}</p>
          {review.basis === 'tags' &&
            (review.ruleTags === null ? (
              <p className="text-muted-foreground">{t('basis.ruleGone')}</p>
            ) : (
              <UserTagChips tags={review.ruleTags} />
            ))}
        </div>
      )}
      {review.reason !== null && (
        <p data-selectable className="[overflow-wrap:anywhere]">
          {t('reason', { reason: review.reason })}
        </p>
      )}
      {review.waitingAt !== null && (
        <div className="grid gap-1" data-testid="review-update">
          <p role="status" className="font-medium">
            {t(review.differences.length === 0 ? 'waiting.publishing' : 'waiting.update', {
              date: when(review.waitingAt)
            })}
          </p>
          {review.differences.length > 0 && <LibraryDifferences areas={review.differences} />}
        </div>
      )}
      {review.changedSinceApproval && (
        <p role="status" className="font-medium text-destructive">
          {t('changed')}
        </p>
      )}
    </div>
  )
}

/** One bot of the list: who owns it, where it stands, how it was liked and copied, and what an admin may do to it. */
function BotCard({
  bot,
  rights,
  when,
  onChanged
}: {
  bot: AdminLibraryBot
  rights: BotsLibraryRights
  when: (iso: string) => string
  onChanged: (bot: AdminLibraryBot) => void
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary')
  return (
    <li className="grid gap-3 rounded-xl border bg-card p-4">
      <div className="grid gap-1">
        <h3 data-selectable className="text-base font-semibold [overflow-wrap:anywhere]">
          {bot.name}
        </h3>
        <p data-selectable className="text-sm [overflow-wrap:anywhere]">
          {t('owner', { owner: bot.owner.email ?? bot.owner.name ?? bot.owner.id })}
          {bot.anonymous && <span className="text-muted-foreground"> · {t('anonymous')}</span>}
        </p>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="font-medium">{t(`state.${bot.state}`)}</span>
        {bot.hiddenBy !== null && <span>{t(`hiddenBy.${bot.hiddenBy}`)}</span>}
        {bot.publishedAt !== null && <span>{t('publishedAt', { date: when(bot.publishedAt) })}</span>}
        {bot.blockedAt !== null && <span>{t('blockedAt', { date: when(bot.blockedAt) })}</span>}
      </p>
      {bot.blockedReason !== null && (
        <p data-selectable className="text-sm [overflow-wrap:anywhere]">
          {t('blockedReason', { reason: bot.blockedReason })}
        </p>
      )}
      {bot.tags.length > 0 && (
        <p data-selectable className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {t('tags', { tags: bot.tags.join(', ') })}
        </p>
      )}
      <ReviewLine review={bot.review} when={when} />
      {(bot.review.state !== BOT_REVIEW_STATE.None ||
        bot.review.waitingAt !== null ||
        bot.review.changedSinceApproval) && <LibraryBotPreview botId={bot.botId} />}
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground">{t('likes')}</dt>
          <dd className="font-medium">{bot.likes}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('copies')}</dt>
          <dd className="font-medium">{bot.copies}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('copiers')}</dt>
          <dd className="font-medium">{bot.copiers}</dd>
        </div>
      </dl>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>{bot.promotedOrder === null ? t('notPromoted') : t('promotedAt', { place: bot.promotedOrder })}</span>
        <span>{bot.landingOrder === null ? t('notOnLanding') : t('landingAt', { place: bot.landingOrder })}</span>
      </p>
      {rights.manage && <BotActions bot={bot} onChanged={onChanged} />}
    </li>
  )
}

/** The figures of the library: the bots in each state, and the sums of the counts of the public bots. */
function Statistics({ figures }: { figures: AdminBotsLibraryList['statistics'] }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary')
  const entries = [
    ['public', figures.public],
    ['blocked', figures.blocked],
    ['hidden', figures.hidden],
    ['promoted', figures.promoted],
    ['landing', figures.landing],
    ['waiting', figures.waiting],
    ['changed', figures.changed],
    ['likes', figures.likes],
    ['copies', figures.copies],
    ['copiers', figures.copiers]
  ] as const
  return (
    <section aria-labelledby="bots-library-figures" className="grid gap-2">
      <h2 id="bots-library-figures" className="text-lg font-semibold">
        {t('figures')}
      </h2>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {entries.map(([key, value]) => (
          <div key={key} className="rounded-xl border bg-card p-3">
            <dt className="text-sm text-muted-foreground">{t(`figure.${key}`)}</dt>
            <dd className="text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/**
 * The bots library of the admin area (task 25.7), not the library of sources: its figures, a search with a filter and an order over the bots that
 * were published, blocked, promoted or marked, and for each bot its owner (which the public never sees) and the acts on it.
 */
export function BotsLibraryPanel({
  first,
  rights,
  timeZone,
  firstSearch = ''
}: {
  first: AdminBotsLibraryList
  rights: BotsLibraryRights
  timeZone: string
  /** What `first` was asked for: a link from a notice opens the list at one bot. */
  firstSearch?: string
}): JSX.Element {
  const t = useTranslations('AdminBotsLibrary')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [search, setSearch] = useState(firstSearch)
  const [tag, setTag] = useState('')
  const [show, setShow] = useState<AdminBotsLibraryShow>(ADMIN_BOTS_LIBRARY_SHOW.Listed)
  const [sort, setSort] = useState<AdminBotsLibrarySort>(ADMIN_BOTS_LIBRARY_SORT.Published)
  // What the list below answers: the pages ask for the same search, whatever is being typed meanwhile
  const [asked, setAsked] = useState<z.infer<typeof adminBotsLibrarySearchSchema>>(
    firstSearch === '' ? {} : { search: firstSearch }
  )
  const [list, setList] = useState(first)
  const found = useApiForm({
    schema: adminBotsLibrarySearchSchema,
    send: (body) => api.POST('/admin/bots-library/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body)
      setList(answer)
    }
  })
  const ask = (page: number): void => {
    void found.run({
      ...(search.trim() !== '' && { search: search.trim() }),
      ...(tag.trim() !== '' && { tag: tag.trim() }),
      show,
      sort,
      page
    })
  }
  // A change of a bot is shown at once; the figures and the order are read again by the next search
  const changed = (bot: AdminLibraryBot): void => {
    // The landing page shows a bot marked, blocked or unmarked at once; the kept copy would end by itself in a minute, so a failure is no matter
    void refreshLandingBots().catch(() => false)
    setList((current) => ({
      ...current,
      bots: current.bots.map((was) => (was.botId === bot.botId ? bot : was))
    }))
  }
  const turn = (to: number): void => {
    void found.run({ ...asked, page: to })
  }
  return (
    <div className="grid gap-6">
      <Statistics figures={list.statistics} />
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          ask(1)
        }}
      >
        <TextField
          action={<SearchButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />}
          name="search"
          type="search"
          label={t('searchLabel')}
          maxLength={LONGEST_BOTS_LIBRARY_SEARCH}
          {...(found.invalid.includes('search') && { error: t('searchInvalid') })}
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
          }}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField
            name="show"
            label={t('showLabel')}
            value={show}
            onChange={(event) => {
              setShow(event.target.value as AdminBotsLibraryShow)
            }}
          >
            {Object.values(ADMIN_BOTS_LIBRARY_SHOW).map((value) => (
              <option key={value} value={value}>
                {t(`show.${value}`)}
              </option>
            ))}
          </SelectField>
          <SelectField
            name="sort"
            label={t('sortLabel')}
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as AdminBotsLibrarySort)
            }}
          >
            {Object.values(ADMIN_BOTS_LIBRARY_SORT).map((value) => (
              <option key={value} value={value}>
                {t(`sort.${value}`)}
              </option>
            ))}
          </SelectField>
          <TextField
            name="tag"
            label={t('tagLabel')}
            maxLength={MAX_TAG_LENGTH}
            {...(found.invalid.includes('tag') && { error: t('tagInvalid') })}
            autoComplete="off"
            value={tag}
            onChange={(event) => {
              setTag(event.target.value)
            }}
          />
        </div>
        <FormFailure failure={found.failure} />
      </form>
      <p role="status" className="text-sm text-muted-foreground">
        {t('found', { count: list.total })}
      </p>
      {list.bots.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <ul aria-label={t('listLabel')} className="grid gap-3">
          {list.bots.map((bot) => (
            <BotCard key={bot.botId} bot={bot} rights={rights} when={zoned.day} onChanged={changed} />
          ))}
        </ul>
      )}
      {list.pages > 1 && (
        <nav aria-label={t('pages')} className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            disabled={found.pending || list.page <= 1}
            onClick={() => {
              turn(list.page - 1)
            }}
          >
            {t('previous')}
          </Button>
          <span className="text-sm">{t('pageOf', { page: list.page, pages: list.pages })}</span>
          <Button
            variant="outline"
            disabled={found.pending || list.page >= list.pages}
            onClick={() => {
              turn(list.page + 1)
            }}
          >
            {t('next')}
          </Button>
        </nav>
      )}
    </div>
  )
}
