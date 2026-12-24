'use client'

import { ChevronDownIcon } from 'lucide-react'
import { type JSX, type ReactNode, useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * A part of a page that folds by its heading (I-185). The page owns whether it is open, so it can open the part itself, as when an entry was just
 * added or a field of it was refused. The heading is a button that says `aria-expanded`; `actions` stay in view while the body is folded.
 */
export function Fold({
  title,
  opened,
  onToggle,
  actions,
  className,
  children
}: {
  /** What the folded part shows of itself. */
  title: ReactNode
  opened: boolean
  onToggle: () => void
  /** Controls that work on the part whether it is open or not. */
  actions?: ReactNode
  className?: string
  children: ReactNode
}): JSX.Element {
  const headingId = useId()
  const bodyId = useId()
  return (
    <section role="group" aria-labelledby={headingId} className={cn('grid gap-2 rounded-lg border p-3', className)}>
      <h3 id={headingId} className="text-sm font-medium">
        <button
          type="button"
          aria-expanded={opened}
          aria-controls={bodyId}
          className="tap-line flex w-full items-center justify-between gap-2 rounded-md text-left break-words outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={onToggle}
        >
          <span className={cn(!opened && 'line-clamp-2')}>{title}</span>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn('size-5 shrink-0 transition-transform', opened && 'rotate-180')}
          />
        </button>
      </h3>
      {actions}
      <div id={bodyId} hidden={!opened} className="grid gap-2">
        {children}
      </div>
    </section>
  )
}
