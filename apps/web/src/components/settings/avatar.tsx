/* eslint-disable @next/next/no-img-element -- the picture is a few kilobytes of the service's own, already a square: nothing for Next's image service to do */
import type { JSX } from 'react'
import { cn } from '@/lib/utils'

const initial = (word: string): string => Array.from(word)[0]?.toUpperCase() ?? ''

/** The initials of a person with no picture: of the first and last words of their name, or the first letter of their email. */
export const initialsOf = (name: string | null, email: string | null): string => {
  const words = (name ?? '').split(/\s+/).filter(Boolean)
  const [first = email?.trim() ?? '', ...rest] = words
  return initial(first) + initial(rest.at(-1) ?? '') || '?'
}

/** A user's avatar, or their initials in its place. */
export function Avatar({
  url,
  alt,
  name,
  email,
  small = false
}: {
  url: string | null
  alt: string
  name: string | null
  email: string | null
  /** The header's size. */
  small?: boolean
}): JSX.Element {
  const size = small ? 'size-9 text-sm' : 'size-16 text-2xl'
  if (url !== null) {
    const pixels = small ? 36 : 64
    return (
      <img
        src={url}
        alt={alt}
        width={pixels}
        height={pixels}
        className={cn('shrink-0 rounded-full object-cover', size)}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-accent font-medium text-accent-foreground',
        size
      )}
    >
      {initialsOf(name, email)}
    </span>
  )
}
