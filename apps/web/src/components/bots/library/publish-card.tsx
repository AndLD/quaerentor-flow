'use client'

import { type BotProfile, BOT_REVIEW_STATE, PUBLISH_BLOCK, type UpdateBotProfile } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

/** What keeps a bot from being put in the library, which the switch cannot change; a missing name is told by the author's own line. */
const REFUSING = new Set<string>([
  PUBLISH_BLOCK.BotBlocked,
  PUBLISH_BLOCK.UserMayNotPublish,
  PUBLISH_BLOCK.AccountNotActive
])

/** The words of what everyone will see and what no one will, which the user reads before the first publishing. */
const SHOWN = [
  'name',
  'description',
  'pictures',
  'settings',
  'requests',
  'sources',
  'posts',
  'author',
  'likes'
] as const
const HIDDEN = ['keys', 'channels', 'private', 'email'] as const

/** The switch of the bots library and what is told about it: the reason a bot is not seen, and what the public sees. */
export function PublishCard({
  profile,
  pending,
  onChange
}: {
  profile: BotProfile
  pending: boolean
  onChange: (change: UpdateBotProfile) => Promise<void>
}): JSX.Element {
  const t = useTranslations('Bots.library.publish')
  const [asking, setAsking] = useState(false)
  const refused = profile.blockedBy !== null && REFUSING.has(profile.blockedBy)
  const first = profile.publishedAt === null
  const named = !profile.anonymous && profile.authorName !== null

  const waiting = profile.published && profile.review === BOT_REVIEW_STATE.Waiting && profile.blockedBy === null
  const rejected = profile.published && profile.review === BOT_REVIEW_STATE.Rejected && profile.blockedBy === null
  const status = profile.public
    ? t('status.public')
    : waiting
      ? t('status.waiting')
      : profile.published
        ? t('status.hidden')
        : t('status.off')
  const reason =
    profile.blockedBy === PUBLISH_BLOCK.BotBlocked
      ? t('reason.blocked', { reason: profile.blockedReason ?? t('reason.none') })
      : profile.blockedBy === PUBLISH_BLOCK.UserMayNotPublish
        ? t('reason.denied', { reason: profile.mayPublishReason ?? t('reason.none') })
        : profile.blockedBy === PUBLISH_BLOCK.AccountNotActive
          ? t('reason.account')
          : profile.review === BOT_REVIEW_STATE.Waiting
            ? t('reason.waiting')
            : profile.review === BOT_REVIEW_STATE.Rejected
              ? t('reason.rejected', { reason: profile.reviewReason ?? t('reason.none') })
              : null

  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <p role="status" data-selectable className="text-sm font-medium">
        {status}
      </p>
      {reason !== null && (
        <p role="alert" data-selectable className="text-sm text-destructive [overflow-wrap:anywhere]">
          {reason}
        </p>
      )}
      <CheckField
        label={t('switch')}
        checked={profile.published}
        disabled={pending || (refused && !profile.published)}
        onChange={(on) => {
          if (on && first) setAsking(true)
          else void onChange({ published: on })
        }}
      />
      {waiting && (
        <div className="grid gap-2" data-testid="review-waiting">
          <p className="text-sm text-muted-foreground">{t('review.waitingHint')}</p>
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={pending}
            onClick={() => {
              void onChange({ published: false })
            }}
          >
            {t('review.takeBack')}
          </Button>
        </div>
      )}
      {rejected && (
        <div className="grid gap-2" data-testid="review-rejected">
          <p className="text-sm text-muted-foreground">{t('review.rejectedHint')}</p>
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={pending}
            onClick={() => {
              void onChange({ published: true })
            }}
          >
            {t('review.askAgain')}
          </Button>
        </div>
      )}
      {profile.reviewRequired && !profile.published && !asking && (
        <p className="text-sm text-muted-foreground" data-testid="review-required">
          {t('review.required')}
        </p>
      )}
      {asking && !profile.published && (
        <div className="grid gap-3 rounded-md border bg-muted/40 p-3 text-sm" data-testid="first-publishing">
          <p className="font-medium">{t('first.title')}</p>
          <div className="grid gap-1">
            <p className="font-medium">{t('first.shown')}</p>
            <ul className="list-disc ps-5">
              {SHOWN.map((word) => (
                <li key={word}>{t(`first.shownList.${word}`)}</li>
              ))}
            </ul>
          </div>
          <div className="grid gap-1">
            <p className="font-medium">{t('first.hidden')}</p>
            <ul className="list-disc ps-5">
              {HIDDEN.map((word) => (
                <li key={word}>{t(`first.hiddenList.${word}`)}</li>
              ))}
            </ul>
          </div>
          <p className="font-medium" data-testid="first-typed">
            {t('first.typed')}
          </p>
          <p data-testid="first-sources">{t('first.sourcesPublic')}</p>
          <p>{t('first.copy')}</p>
          <p>{t('first.preview')}</p>
          {/* A user with no name who is not anonymous is told by the author's own line below, and by the button that waits */}
          {(named || profile.anonymous) && (
            <p data-selectable data-testid="first-author">
              {named ? t('first.named', { name: profile.authorName ?? '' }) : t('first.anonymous')}
            </p>
          )}
          {profile.reviewRequired && (
            <p className="font-medium" data-testid="first-review">
              {t('first.review')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={pending || (!named && !profile.anonymous)}
              onClick={() => {
                setAsking(false)
                void onChange({ published: true })
              }}
            >
              {t(profile.reviewRequired ? 'first.ask' : 'first.publish')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAsking(false)
              }}
            >
              {t('first.cancel')}
            </Button>
          </div>
        </div>
      )}
      <CheckField
        label={t('anonymous')}
        checked={profile.anonymous}
        disabled={pending}
        onChange={(anonymous) => {
          void onChange({ anonymous })
        }}
      />
      {profile.published && (
        <div className="grid gap-1" data-testid="hide-runs">
          <CheckField
            label={t('hideRuns')}
            checked={profile.hideRuns}
            disabled={pending}
            onChange={(hideRuns) => {
              void onChange({ hideRuns })
            }}
          />
          <p className="text-sm text-muted-foreground">{t('hideRunsHint')}</p>
        </div>
      )}
      {profile.published && (
        <div className="grid gap-1" data-testid="auto-update">
          <CheckField
            label={t('autoUpdate')}
            checked={profile.autoUpdate}
            disabled={pending}
            onChange={(autoUpdate) => {
              void onChange({ autoUpdate })
            }}
          />
          <p className="text-sm text-muted-foreground">{t('autoUpdateHint')}</p>
        </div>
      )}
      {profile.anonymous ? (
        <p className="text-sm text-muted-foreground">{t('authorAnonymous')}</p>
      ) : profile.authorName === null ? (
        <p role="status" className="text-sm">
          {t('authorUnnamed')}{' '}
          <Link href="/app/settings" className="font-medium underline underline-offset-4">
            {t('toSettings')}
          </Link>
        </p>
      ) : (
        <p data-selectable className="text-sm text-muted-foreground">
          {t('authorNamed', { name: profile.authorName })}
        </p>
      )}
    </SettingsCard>
  )
}
