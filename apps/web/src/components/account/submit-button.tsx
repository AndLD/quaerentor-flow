import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { PendingLabel } from './pending-label'

/**
 * The button of a form: off and named for what is going on while the request waits, so that it is sent once. It is as wide as its words, and
 * wide as its form only where one button is the whole step: the forms of an account (I-83).
 */
export function SubmitButton({
  pending,
  label,
  pendingLabel,
  wide = false
}: {
  pending: boolean
  label: string
  pendingLabel: string
  wide?: boolean
}): JSX.Element {
  return (
    <Button type="submit" disabled={pending} className={cn('h-auto min-h-9 whitespace-normal', wide && 'w-full')}>
      <PendingLabel pending={pending} label={label} pendingLabel={pendingLabel} />
    </Button>
  )
}
