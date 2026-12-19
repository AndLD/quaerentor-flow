import type { JSX } from 'react'
import { cn } from '@/lib/utils'

/**
 * The words of a button that waits for a request: both stand in one place, so that the button keeps its width while it is named for what is
 * going on. Only the one shown is read and seen.
 */
export function PendingLabel({
  pending,
  label,
  pendingLabel
}: {
  pending: boolean
  label: string
  pendingLabel: string
}): JSX.Element {
  return (
    <span className="grid">
      <span aria-hidden={pending || undefined} className={cn('col-start-1 row-start-1', pending && 'invisible')}>
        {label}
      </span>
      <span aria-hidden={!pending || undefined} className={cn('col-start-1 row-start-1', !pending && 'invisible')}>
        {pendingLabel}
      </span>
    </span>
  )
}
