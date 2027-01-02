import { REPORT_AUTHOR, type ReportMessage } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { cn } from '@/lib/utils'

/** The messages of a report in the order they were written: the person's own, and the answers of the support, which name no admin. */
export function ReportConversation({
  messages,
  timeZone,
  authors
}: {
  messages: readonly ReportMessage[]
  timeZone: string
  /** The words that name the two sides where the reader is not the person who wrote: the admins' board says "the user" and "the support" (task 18.4). */
  authors?: { readonly user: string; readonly admin: string }
}): JSX.Element {
  const t = useTranslations('Reports')
  const { time } = useZonedTime(timeZone)
  return (
    <ol className="grid gap-3">
      {messages.map((message) => {
        const own = message.author === REPORT_AUTHOR.User
        return (
          <li
            key={message.id}
            className={cn('grid min-w-0 gap-2 rounded-md border p-3', own ? 'bg-background' : 'bg-accent/40')}
          >
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">
                {authors === undefined ? t(own ? 'author.user' : 'author.admin') : own ? authors.user : authors.admin}
              </span>
              {' · '}
              <time dateTime={message.createdAt}>{time(message.createdAt)}</time>
            </p>
            <p data-selectable className="wrap-anywhere whitespace-pre-wrap">
              {message.text}
            </p>
            {message.pictures.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {message.pictures.map((picture, place) => (
                  <li key={picture.url} className="min-w-0">
                    <a href={picture.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a picture that only this person and the support may open: no address for Next's image service */}
                      <img
                        src={picture.url}
                        alt={t('picture.alt', { number: place + 1 })}
                        className="h-28 max-w-full rounded-md border object-contain"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ol>
  )
}
