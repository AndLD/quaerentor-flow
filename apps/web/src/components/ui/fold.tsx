'use client'

import { ChevronDownIcon } from 'lucide-react'
import { type JSX, type ReactNode, useId, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * A part of a page that starts folded and is opened and closed by its heading, a button that a keyboard presses as well (I-187). Its `summary`
 * stays in the heading, folded or open: what a reader must not miss goes there, and `alert` marks it so.
 */
export function Fold({
  title,
  summary,
  alert = false,
  level = 2,
  children
}: {
  title: string
  /** One line of what the folded part holds, in words. */
  summary?: string
  /** Whether the summary says that something needs attention: it is told in bold red, and its words say it as well. */
  alert?: boolean
  /** The level of the heading in the page's outline. */
  level?: 2 | 3
  children: ReactNode
}): JSX.Element {
  const headingId = useId()
  const bodyId = useId()
  const [opened, setOpened] = useState(false)
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <section aria-labelledby={headingId} className="grid gap-3">
      <Heading id={headingId} className={cn(level === 2 ? 'text-lg font-semibold' : 'font-medium')}>
        <button
          type="button"
          aria-expanded={opened}
          aria-controls={bodyId}
          className="flex w-full items-start justify-between gap-2 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => {
            setOpened(!opened)
          }}
        >
          <span className="min-w-0 break-words">
            {title}
            {summary !== undefined && (
              <span className={alert ? 'font-medium text-destructive' : 'font-normal text-muted-foreground'}>
                {' '}
                · {summary}
              </span>
            )}
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn('mt-0.5 size-5 shrink-0 transition-transform', opened && 'rotate-180')}
          />
        </button>
      </Heading>
      <div id={bodyId} hidden={!opened} className="grid gap-3">
        {children}
      </div>
    </section>
  )
}
