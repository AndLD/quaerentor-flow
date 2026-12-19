import type { JSX, ReactNode } from 'react'

/** A centred title with a short text and what to do next: the empty pages and the error pages. */
export function Notice({
  title,
  text,
  branded = false,
  children
}: {
  title: string
  text: string
  /** The heading in the brand's gradient: the key headings of the public site. */
  branded?: boolean
  children?: ReactNode
}): JSX.Element {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <h1 className={branded ? 'text-brand text-4xl sm:text-5xl' : 'text-2xl'}>{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      {children}
    </section>
  )
}
