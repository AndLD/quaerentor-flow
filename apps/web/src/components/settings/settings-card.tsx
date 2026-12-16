import { type JSX, type ReactNode, useId } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'

/** A card of the settings page: a region named by its heading, with the one thing it saves by itself. */
export function SettingsCard({
  title,
  lead,
  children
}: {
  title: string
  lead?: string
  children: ReactNode
}): JSX.Element {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardHeader>
          <h2 id={headingId} className="text-lg leading-none font-semibold">
            {title}
          </h2>
          {lead !== undefined && <CardDescription>{lead}</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-4">{children}</CardContent>
      </Card>
    </section>
  )
}
