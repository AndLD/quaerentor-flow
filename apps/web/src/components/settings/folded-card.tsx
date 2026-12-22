'use client'

import { ChevronDownIcon } from 'lucide-react'
import { type JSX, type ReactNode, useId, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** A card that starts folded and is opened and closed by its heading, which says how much it holds (I-135). */
export function FoldedCard({
  title,
  size,
  lead,
  children
}: {
  title: string
  /** What the folded card holds, in words: "3 items". */
  size: string
  lead?: string
  children: ReactNode
}): JSX.Element {
  const headingId = useId()
  const bodyId = useId()
  const [opened, setOpened] = useState(false)
  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardHeader>
          <h2 id={headingId} className="text-lg leading-none font-semibold">
            <button
              type="button"
              aria-expanded={opened}
              aria-controls={bodyId}
              className="flex w-full items-center justify-between gap-2 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => {
                setOpened(!opened)
              }}
            >
              <span>
                {title} <span className="font-normal text-muted-foreground">· {size}</span>
              </span>
              <ChevronDownIcon
                aria-hidden="true"
                className={cn('size-5 shrink-0 transition-transform', opened && 'rotate-180')}
              />
            </button>
          </h2>
          {opened && lead !== undefined && <CardDescription>{lead}</CardDescription>}
        </CardHeader>
        <CardContent id={bodyId} hidden={!opened} className="grid gap-4">
          {children}
        </CardContent>
      </Card>
    </section>
  )
}
