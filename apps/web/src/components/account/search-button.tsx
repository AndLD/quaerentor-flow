import { LoaderCircleIcon, SearchIcon } from 'lucide-react'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'

/** The button of a search, a magnifier beside the field: named for a screen reader and in its tooltip, and turning while the search runs. */
export function SearchButton({
  pending,
  label,
  pendingLabel
}: {
  pending: boolean
  label: string
  pendingLabel: string
}): JSX.Element {
  const name = pending ? pendingLabel : label
  return (
    <Button type="submit" size="icon" disabled={pending} aria-label={name} title={name}>
      {pending ? <LoaderCircleIcon aria-hidden="true" className="animate-spin" /> : <SearchIcon aria-hidden="true" />}
    </Button>
  )
}
