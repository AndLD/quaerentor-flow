import type { JSX } from 'react'
import { Button } from '@/components/ui/button'

/** The button of a form: off and named for what is going on while the request waits, so that it is sent once. */
export function SubmitButton({
  pending,
  label,
  pendingLabel
}: {
  pending: boolean
  label: string
  pendingLabel: string
}): JSX.Element {
  return (
    <Button type="submit" disabled={pending} className="w-full">
      {pending ? pendingLabel : label}
    </Button>
  )
}
