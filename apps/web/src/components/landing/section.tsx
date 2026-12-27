import type { JSX, ReactNode } from 'react'

/** A section of the landing page: a heading, an optional lead and the content. */
export function Section({
  id,
  title,
  lead,
  children
}: {
  id: string
  title: string
  lead?: string
  children: ReactNode
}): JSX.Element {
  return (
    // The id is the address that a link opens the page at (I-226); the heading keeps its own for the section's name
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-6 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 id={`${id}-title`} className="text-2xl sm:text-3xl">
          {title}
        </h2>
        {lead === undefined ? null : <p className="text-muted-foreground">{lead}</p>}
      </div>
      {children}
    </section>
  )
}
