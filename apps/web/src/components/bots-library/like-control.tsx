'use client'

import type { BotLike } from '@quaerentor/contracts'
import { ThumbsUpIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { THUMB, type Thumb } from '@/lib/bots-library/likes'
import { useApiForm } from '@/lib/forms/use-api-form'
import { cn } from '@/lib/utils'

/** Where the thumb sits: on the page of a bot, as a button with a word, or on its card, as a thumb and the count. */
export const LIKE_PLACE = { Page: 'page', Card: 'card' } as const
export type LikePlace = (typeof LIKE_PLACE)[keyof typeof LIKE_PLACE]

const NOTHING = z.object({})

/** The sign-in page with the way back to where the visitor was. */
const signInHref = (next: string): string => `/sign-in?next=${encodeURIComponent(next)}`

interface Thumbs {
  readonly botId: string
  readonly name: string
  readonly likes: number
  readonly thumb: Thumb
  readonly liked: boolean
  readonly place: LikePlace
  /** The path, without its language, that the sign-in brings a visitor back to. */
  readonly next: string
}

/** The count of likes with its thumb, which a card shows where the viewer cannot press. */
function CardCount({ likes, title }: { likes: number; title?: string }): JSX.Element {
  const t = useTranslations('BotLike')
  return (
    <span className="flex items-center gap-1.5" data-testid="bot-card-likes" title={title}>
      <ThumbsUpIcon aria-hidden="true" className="size-4" />
      <span className="tabular-nums">{t('count', { count: likes })}</span>
    </span>
  )
}

/**
 * The thumb of a bot of the bots library (task 25.5), on its page and on its card. A visitor with no account sees the count and a link to the
 * sign-in that brings them back here; a signed-in user presses to like and presses again to take the like back; the owner of the bot sees the count
 * alone, since their own like counts for nothing; when the viewer cannot be told, the count stays and nothing can be pressed.
 */
export function LikeControl(props: Thumbs): JSX.Element {
  const t = useTranslations('BotLike')
  const { name, likes, thumb, place, next } = props
  const onCard = place === LIKE_PLACE.Card

  if (thumb === THUMB.Press) return <PressableLike {...props} />
  if (thumb === THUMB.SignIn) {
    return onCard ? (
      <Link
        href={signInHref(next)}
        data-testid="bot-card-likes"
        aria-label={t('signInTo', { name })}
        title={t('signIn')}
        className="relative z-10 -m-1.5 flex min-h-8 items-center gap-1.5 rounded-md p-1.5 underline-offset-4 hover:underline"
      >
        <ThumbsUpIcon aria-hidden="true" className="size-4" />
        <span className="tabular-nums">{t('count', { count: likes })}</span>
      </Link>
    ) : (
      <Button asChild variant="outline" data-testid="like-sign-in">
        <Link href={signInHref(next)}>
          <ThumbsUpIcon aria-hidden="true" />
          {t('signIn')}
        </Link>
      </Button>
    )
  }
  if (thumb === THUMB.Own) {
    return onCard ? (
      <CardCount likes={likes} title={t('own')} />
    ) : (
      <p className="text-sm text-muted-foreground" data-testid="like-own">
        {t('own')}
      </p>
    )
  }
  return onCard ? <CardCount likes={likes} /> : <></>
}

/**
 * The thumb that a signed-in user presses. The button is off while a press is on its way, so that two presses never go together from one page; the
 * API keeps one like for a user and a bot whatever the presses, and the page is read again so that every count on it follows.
 */
function PressableLike({ botId, name, likes, liked, place }: Thumbs): JSX.Element {
  const t = useTranslations('BotLike')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [answer, setAnswer] = useState<BotLike | null>(null)
  const isLiked = answer?.liked ?? liked
  const shown = answer?.likes ?? likes
  const params = { params: { path: { botId } } }
  const press = useApiForm({
    schema: NOTHING,
    send: () =>
      isLiked
        ? api.DELETE('/bots-library/bots/{botId}/like', params)
        : api.PUT('/bots-library/bots/{botId}/like', params),
    onSuccess: (_body, done: BotLike) => {
      setAnswer(done)
      router.refresh()
    }
  })
  const toggle = (): void => {
    void press.run({})
  }
  const onCard = place === LIKE_PLACE.Card
  return (
    <>
      {onCard ? (
        <button
          type="button"
          data-testid="bot-card-likes"
          aria-pressed={isLiked}
          aria-label={t('likeBot', { name })}
          disabled={press.pending}
          onClick={toggle}
          className="relative z-10 -m-1.5 flex min-h-8 items-center gap-1.5 rounded-md p-1.5 outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
        >
          <ThumbsUpIcon aria-hidden="true" className={cn('size-4', isLiked && 'fill-current')} />
          <span className="tabular-nums">{t('count', { count: shown })}</span>
        </button>
      ) : (
        <Button
          type="button"
          variant={isLiked ? 'default' : 'outline'}
          data-testid="like-button"
          aria-pressed={isLiked}
          disabled={press.pending}
          onClick={toggle}
        >
          <ThumbsUpIcon aria-hidden="true" className={cn(isLiked && 'fill-current')} />
          {t('like')}
        </Button>
      )}
      {press.failure !== null && (
        <span className={cn(onCard && 'relative z-10 w-full')}>
          <FormFailure failure={press.failure} />
        </span>
      )}
    </>
  )
}
