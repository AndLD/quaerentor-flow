import { type JSX, type ReactNode, useId } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'

/** A card of the settings page: a region named by its heading, with the one thing it saves by itself. */
export function SettingsCard({
  title,
  lead,
  selectable,
  id,
  children
}: {
  title: string
  lead?: string
  /** A heading that is a user's data, a name or an email, can be copied; the words of the page cannot (I-89). */
  selectable?: boolean
  /** Where a link to the card leads. */
  id?: string
  children: ReactNode
}): JSX.Element {
  const headingId = useId()
  return (
    <section id={id} aria-labelledby={headingId}>
      <Card>
        <CardHeader>
          <h2 id={headingId} data-selectable={selectable} className="text-lg leading-none font-semibold wrap-anywhere">
            {title}
          </h2>
          {lead !== undefined && <CardDescription data-selectable={selectable}>{lead}</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-4">{children}</CardContent>
      </Card>
    </section>
  )
}
