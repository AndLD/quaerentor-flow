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
  wide = false,
  onPress
}: {
  pending: boolean
  label: string
  pendingLabel: string
  wide?: boolean
  /** Runs when the button is pressed, before the form is sent: a form with a second submit button says which one it was. */
  onPress?: () => void
}): JSX.Element {
  return (
    <Button
      type="submit"
      disabled={pending}
      className={cn('h-auto min-h-9 whitespace-normal', wide && 'w-full')}
      {...(onPress && { onClick: onPress })}
    >
      <PendingLabel pending={pending} label={label} pendingLabel={pendingLabel} />
    </Button>
  )
}
