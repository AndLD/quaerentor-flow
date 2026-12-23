'use client'

import {
  API_ERROR_CODE,
  DIGEST_CHANNEL,
  publishReviewSchema,
  REVIEW_AT_END,
  type Review,
  type ReviewBlock,
  type RunDetail,
  type ReviewPreview
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PendingLabel } from '@/components/account/pending-label'
import { PostMessage } from '@/components/bots/post/post-messages'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ReviewRules } from '@/components/bots/runs/review-rules'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'
import {
  changedDrafts,
  editsOf,
  REVIEW_TAG,
  type ReviewDrafts,
  type ReviewTag,
  withLine,
  withLineAfter,
  withoutLine,
  wrapped
} from '@/lib/bots/review-draft'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** How long after the last key the preview of the text is asked for. */
const PREVIEW_AFTER_MS = 400

const NOTHING = z.object({})

/** The tags the toolbar offers, with the key of their label. */
const TOOLS: readonly { tag: ReviewTag; label: 'bold' | 'italic' | 'underline' | 'spoiler' | 'code' }[] = [
  { tag: REVIEW_TAG.Bold, label: 'bold' },
  { tag: REVIEW_TAG.Italic, label: 'italic' },
  { tag: REVIEW_TAG.Underline, label: 'underline' },
  { tag: REVIEW_TAG.Spoiler, label: 'spoiler' },
  { tag: REVIEW_TAG.Code, label: 'code' }
]

type ShownPost = RunDetail['posts'][number]
type Asked = 'publish' | 'discard'

/**
 * A post that waits for its user's review: each channel's post as the channel will show it, its text editable line by line with the
 * formatting kept, the count of the messages it makes, and the two ways out, each asked once. A page left with a change not sent is asked
 * about first.
 */
export function ReviewCard({
  botId,
  runId,
  posts,
  review,
  timeZone
}: {
  botId: string
  runId: string
  posts: readonly ShownPost[]
  /** The review of the waiting post, with the rules it waits under. */
  review: Review
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Runs.review')
  const router = useRouter()
  const { time: when } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const initial: ReviewDrafts = Object.fromEntries(posts.map((post) => [post.destinationId, post.blocks ?? []]))
  const [initialDrafts] = useState(initial)
  const [drafts, setDrafts] = useState<ReviewDrafts>(initial)
  const [shown, setShown] = useState<ReviewPreview['posts']>(
    posts.map(({ destinationId, messages }) => ({
      destinationId,
      messages: messages.map(({ kind, body }) => ({ kind, body }))
    }))
  )
  const [refused, setRefused] = useState<Failure | null>(null)
  const [asking, setAsking] = useState<Asked | null>(null)
  const [done, setDone] = useState<Asked | null>(null)
  const dirty = !done && changedDrafts(initialDrafts, drafts)
  const params = { params: { path: { botId, runId } } }

  // The preview is asked for by the service, which checks the text as a publish does: what is shown is what is sent
  useEffect(() => {
    if (!changedDrafts(initialDrafts, drafts)) return
    const timer = setTimeout(() => {
      api
        .POST('/bots/{botId}/runs/{runId}/review/preview', {
          ...params,
          body: { edits: editsOf(initialDrafts, drafts) }
        })
        .then(({ data, error }) => {
          if (data !== undefined) {
            setShown(data.posts)
            setRefused(null)
          } else {
            setRefused(failureOf(error))
          }
        })
        .catch(() => {
          setRefused(NETWORK_FAILURE)
        })
    }, PREVIEW_AFTER_MS)
    return () => {
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts])

  useLeaveWarning(dirty, t('leave'))

  const decided = (decision: Asked): { onSuccess: () => void; onRefused: (failure: Failure) => boolean } => ({
    onSuccess: () => {
      setAsking(null)
      setDone(decision)
      router.refresh()
    },
    // Published, discarded or expired meanwhile: the page says so and shows what became of the post
    onRefused: (failure) => {
      setAsking(null)
      if (failure === API_ERROR_CODE.ReviewDecided) router.refresh()
      return false
    }
  })
  const publish = useApiForm({
    schema: publishReviewSchema,
    send: (body) => api.POST('/bots/{botId}/runs/{runId}/review/publish', { ...params, body }),
    ...decided('publish')
  })
  const discard = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/bots/{botId}/runs/{runId}/review/discard', params),
    ...decided('discard')
  })
  const working = publish.pending || discard.pending

  const setBlock = (destinationId: string, index: number, block: ReviewBlock): void => {
    setDrafts((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, blocks]) => [
          id,
          id === destinationId ? blocks.map((other, at) => (at === index ? block : other)) : blocks
        ])
      )
    )
  }

  const leadOf = (): string => {
    if (review.expiresAt === undefined) return t('leadNoExpiry')
    return t(review.atEnd === REVIEW_AT_END.Publish ? 'leadPublish' : 'lead', { until: when(review.expiresAt) })
  }

  return (
    <SettingsCard title={t('title')} lead={leadOf()}>
      <ReviewRules review={review} timeZone={timeZone} />
      {posts.map((post) => (
        <ChannelPost
          key={post.destinationId}
          post={post}
          blocks={drafts[post.destinationId] ?? []}
          messages={shown.find(({ destinationId }) => destinationId === post.destinationId)?.messages ?? post.messages}
          disabled={working || done !== null}
          onBlock={(index, block) => {
            setBlock(post.destinationId, index, block)
          }}
        />
      ))}
      <FormFailure failure={refused} />
      {done === null && asking === null && (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={working || refused !== null}
            onClick={() => {
              setAsking('publish')
            }}
          >
            {t('publishButton')}
          </Button>
          <Button
            variant="outline"
            disabled={working}
            onClick={() => {
              setAsking('discard')
            }}
          >
            {t('discardButton')}
          </Button>
        </div>
      )}
      {asking !== null && done === null && (
        <div role="group" aria-label={t(`${asking}.confirm`)} className="grid gap-3">
          <p>{t(`${asking}.confirm`)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant={asking === 'discard' ? 'outline' : 'default'}
              className={asking === 'discard' ? 'border-destructive text-destructive' : undefined}
              disabled={working}
              onClick={() => {
                if (asking === 'publish') void publish.run({ edits: editsOf(initialDrafts, drafts) })
                else void discard.run({})
              }}
            >
              <PendingLabel pending={working} label={t(`${asking}.yes`)} pendingLabel={t('working')} />
            </Button>
            <Button
              variant="ghost"
              disabled={working}
              onClick={() => {
                setAsking(null)
              }}
            >
              {t('back')}
            </Button>
          </div>
        </div>
      )}
      <FormStatus text={done === null ? null : t(`${done}.done`)} />
      <FormFailure failure={publish.failure ?? discard.failure} />
    </SettingsCard>
  )
}

function ChannelPost({
  post,
  blocks,
  messages,
  disabled,
  onBlock
}: {
  post: ShownPost
  blocks: readonly ReviewBlock[]
  messages: ReviewPreview['posts'][number]['messages']
  disabled: boolean
  onBlock: (index: number, block: ReviewBlock) => void
}): JSX.Element {
  const t = useTranslations('Runs.review')
  const posts = useTranslations('Runs.posts')
  const name = post.channel === DIGEST_CHANNEL ? posts('digest') : post.channel
  return (
    <section aria-label={name} className="grid min-w-0 gap-3">
      <h3 data-selectable className="font-semibold break-all">
        {name}
      </h3>
      <p className="text-sm text-muted-foreground">{t('count', { count: messages.length })}</p>
      <div className="grid gap-2">
        {messages.map((message, index) => (
          <PostMessage key={index} kind={message.kind} body={message.body} />
        ))}
      </div>
      <details className="grid gap-3 rounded-lg border p-3">
        <summary className="min-h-6 cursor-pointer font-medium">{t('edit', { channel: name })}</summary>
        <p className="text-sm text-muted-foreground">{t('editHint')}</p>
        {blocks.map((block, index) => (
          <BlockEditor
            key={index}
            block={block}
            number={index + 1}
            disabled={disabled}
            onChange={(changed) => {
              onBlock(index, changed)
            }}
          />
        ))}
      </details>
    </section>
  )
}

function BlockEditor({
  block,
  number,
  disabled,
  onChange
}: {
  block: ReviewBlock
  number: number
  disabled: boolean
  onChange: (block: ReviewBlock) => void
}): JSX.Element {
  const t = useTranslations('Runs.review')
  return (
    <fieldset className="grid min-w-0 gap-2 border-0 p-0">
      <legend className="text-sm font-medium">
        {block.kind === 'quote' ? t('topic', { number }) : t('block', { number })}
      </legend>
      {block.kind === 'quote' && (
        <Textarea
          aria-label={t('heading', { number })}
          rows={1}
          value={block.heading}
          disabled={disabled}
          onChange={(event) => {
            onChange({ ...block, heading: event.target.value.replaceAll(/[\n\r]/g, ' ') })
          }}
        />
      )}
      {block.lines.map((line, index) => (
        <LineEditor
          key={index}
          number={number}
          index={index}
          text={line}
          disabled={disabled}
          onText={(text) => {
            onChange(withLine(block, index, text))
          }}
          onAddAfter={() => {
            onChange(withLineAfter(block, index))
          }}
          onRemove={() => {
            onChange(withoutLine(block, index))
          }}
        />
      ))}
      {block.lines.length === 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit"
          disabled={disabled}
          onClick={() => {
            onChange({ ...block, lines: [''] })
          }}
        >
          {t('addLine')}
        </Button>
      )}
    </fieldset>
  )
}

/** One line of a post as Telegram's HTML, with the buttons that put a tag around the part of it that is selected. */
function LineEditor({
  number,
  index,
  text,
  disabled,
  onText,
  onAddAfter,
  onRemove
}: {
  number: number
  index: number
  text: string
  disabled: boolean
  onText: (text: string) => void
  onAddAfter: () => void
  onRemove: () => void
}): JSX.Element {
  const t = useTranslations('Runs.review')
  // What is selected in the line, as the field last said: the buttons act on it even after they took the focus
  const [selection, setSelection] = useState({ from: 0, to: 0 })
  const around = (open: string, close: string): void => {
    const { text: changed, caret } = wrapped(text, selection.from, selection.to, open, close)
    onText(changed)
    setSelection({ from: caret, to: caret })
  }
  const link = (): void => {
    const address = window.prompt(t('linkAsk'), 'https://')
    if (address === null || address.trim() === '') return
    around(`<a href="${address.trim().replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">`, '</a>')
  }
  const tool = (label: string, press: () => void): JSX.Element => (
    <Button
      key={label}
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      onClick={press}
    >
      {label}
    </Button>
  )
  return (
    <div className="grid gap-1">
      <div role="toolbar" aria-label={t('tools', { number, line: index + 1 })} className="flex flex-wrap gap-1">
        {TOOLS.map(({ tag, label }) =>
          tool(t(`tool.${label}`), () => {
            around(`<${tag}>`, `</${tag}>`)
          })
        )}
        {tool(t('tool.link'), link)}
      </div>
      <Textarea
        aria-label={t('line', { number, line: index + 1 })}
        rows={2}
        value={text}
        disabled={disabled}
        onSelect={(event) => {
          setSelection({ from: event.currentTarget.selectionStart, to: event.currentTarget.selectionEnd })
        }}
        onChange={(event) => {
          onText(event.target.value.replaceAll(/[\n\r]/g, ' '))
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={onAddAfter}>
          {t('addLine')}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={onRemove}>
          {t('removeLine', { line: index + 1 })}
        </Button>
      </div>
    </div>
  )
}

/** Asks before a page with a change not sent is left: by closing the tab or reloading, and by a link of the website. */
function useLeaveWarning(dirty: boolean, message: string): void {
  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    const onClick = (event: MouseEvent): void => {
      const link = (event.target as Element | null)?.closest('a[href]')
      if (link === null || link === undefined || link.getAttribute('target') === '_blank') return
      if (!window.confirm(message)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty, message])
}
