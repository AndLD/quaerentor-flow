import type { UserTag } from '@quaerentor/contracts'
import { CheckIcon } from 'lucide-react'
import type { JSX, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** What a chip of a user's tag takes from its colour: the fill and the ink that globals.css gives it for each theme. */
const CHIP =
  'inline-flex max-w-full items-center gap-1 rounded-full border border-(--tag-ink) bg-(--tag-fill) px-2.5 py-0.5 text-xs font-medium text-(--tag-ink)'

/** A tag the admins put on a user (task 13.20): its title always written, in its colour, so that the colour alone says nothing. */
export function UserTagChip({
  tag,
  children
}: {
  tag: Pick<UserTag, 'title' | 'colour'>
  children?: ReactNode
}): JSX.Element {
  return (
    <span data-tag-colour={tag.colour} className={CHIP}>
      <span data-selectable className="wrap-anywhere">
        {tag.title}
      </span>
      {children}
    </span>
  )
}

/** The tags of a user side by side; none draws nothing. */
export function UserTagChips({
  tags
}: {
  tags: readonly Pick<UserTag, 'id' | 'title' | 'colour'>[]
}): JSX.Element | null {
  if (tags.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag.id} className="max-w-full">
          <UserTagChip tag={tag} />
        </li>
      ))}
    </ul>
  )
}

/** A tag as a switch: pressed when chosen, with a mark beside the title so that the state is not the colour's alone. */
export function UserTagToggle({
  tag,
  pressed,
  disabled,
  label,
  onToggle
}: {
  tag: Pick<UserTag, 'title' | 'colour'>
  pressed: boolean
  disabled?: boolean
  /** What a screen reader hears; the title when none. */
  label?: string
  onToggle: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      data-tag-colour={tag.colour}
      aria-pressed={pressed}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        CHIP,
        'min-h-8 cursor-pointer px-3 py-1 text-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60',
        pressed ? 'ring-2 ring-(--tag-ink)' : 'opacity-90'
      )}
    >
      {pressed && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
      <span className="wrap-anywhere">{tag.title}</span>
    </button>
  )
}
