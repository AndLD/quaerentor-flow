import type { JSX } from 'react'

/** A short good word for the person, announced politely and not as an error. */
export function FormStatus({ text }: { text: string | null }): JSX.Element | null {
  if (text === null) return null
  return (
    <p role="status" className="text-sm text-success-text">
      {text}
    </p>
  )
}
