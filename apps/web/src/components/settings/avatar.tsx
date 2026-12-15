/* eslint-disable @next/next/no-img-element -- the picture is a few kilobytes of the service's own, already a square: nothing for Next's image service to do */
import type { JSX } from 'react'

/** The first letter of what a person is called, for the avatar they have none of. */
export const initialOf = (text: string): string => Array.from(text.trim())[0]?.toUpperCase() ?? '?'

/** A user's avatar, or the first letter of their name or email in its place. */
export function Avatar({ url, alt, fallback }: { url: string | null; alt: string; fallback: string }): JSX.Element {
  if (url !== null)
    return <img src={url} alt={alt} width={64} height={64} className="size-16 shrink-0 rounded-full object-cover" />
  return (
    <span
      aria-hidden="true"
      className="flex size-16 shrink-0 items-center justify-center rounded-full bg-accent text-2xl font-medium text-accent-foreground"
    >
      {initialOf(fallback)}
    </span>
  )
}
