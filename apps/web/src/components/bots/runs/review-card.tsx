'use client'

import {
  API_ERROR_CODE,
  DIGEST_CHANNEL,
  publishReviewSchema,
  type ReviewBlock,
  type RunDetail,
  type ReviewPreview
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PendingLabel } from '@/components/account/pending-label'
import { PostMessage } from '@/components/bots/post/post-messages'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { type Failure, NETWORK_FAILURE } from '@/lib/forms/failure'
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
import { useRunTime } from './use-run-time'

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
  expiresAt,
  timeZone
}: {
  botId: string
  runId: string
  posts: readonly ShownPost[]
  expiresAt: string
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Runs.review')
  const router = useRouter()
  const when = useRunTime(timeZone)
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
            setRefused((error as { code?: Failure } | undefined)?.code ?? NETWORK_FAILURE)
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
    setDrafts((current) => ({
      ...current,
      [destinationId]: (current[destinationId] ?? []).map((other, at) => (at === index ? block : other))
    }))
  }

  return (
    <SettingsCard title={t('title')} lead={t('lead', { until: when(expiresAt) })}>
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
        <summary className="cursor-pointer font-medium">{t('edit', { channel: name })}</summary>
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
  const fields = useRef(new Map<number, HTMLTextAreaElement>())
  const around = (index: number, open: string, close: string): void => {
    const field = fields.current.get(index)
    if (field === undefined) return
    const { text, caret } = wrapped(block.lines[index] ?? '', field.selectionStart, field.selectionEnd, open, close)
    onChange(withLine(block, index, text))
    requestAnimationFrame(() => {
      field.focus()
      field.setSelectionRange(caret, caret)
    })
  }
  const link = (index: number): void => {
    const address = window.prompt(t('linkAsk'), 'https://')
    if (address === null || address.trim() === '') return
    around(index, `<a href="${address.trim().replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">`, '</a>')
  }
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
        <div key={index} className="grid gap-1">
          <div role="toolbar" aria-label={t('tools', { number, line: index + 1 })} className="flex flex-wrap gap-1">
            {TOOLS.map(({ tag, label }) => (
              <Button
                key={tag}
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onMouseDown={(event) => {
                  event.preventDefault()
                }}
                onClick={() => {
                  around(index, `<${tag}>`, `</${tag}>`)
                }}
              >
                {t(`tool.${label}`)}
              </Button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={() => {
                link(index)
              }}
            >
              {t('tool.link')}
            </Button>
          </div>
          <Textarea
            aria-label={t('line', { number, line: index + 1 })}
            rows={2}
            value={line}
            disabled={disabled}
            ref={(element) => {
              if (element === null) fields.current.delete(index)
              else fields.current.set(index, element)
            }}
            onChange={(event) => {
              onChange(withLine(block, index, event.target.value.replaceAll(/[\n\r]/g, ' ')))
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => {
                onChange(withLineAfter(block, index))
              }}
            >
              {t('addLine')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => {
                onChange(withoutLine(block, index))
              }}
            >
              {t('removeLine', { line: index + 1 })}
            </Button>
          </div>
        </div>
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
