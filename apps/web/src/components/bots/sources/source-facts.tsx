import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** A source's name with its address, its kind and the marks beside them. */
export function SourceFacts({
  kind,
  name,
  address,
  marks,
  note
}: {
  kind: 'feed' | 'domain' | 'outlet'
  name: string
  address: string
  marks: readonly string[]
  /** A line beside the source that says what the option to leave out the media of Russia does to it (I-94). */
  note?: string | undefined
}): JSX.Element {
  const t = useTranslations('Bots.sources')
  return (
    <div data-selectable className="grid min-w-0 gap-1">
      <p className="font-medium break-words">{name}</p>
      <p className="text-sm break-all text-muted-foreground">{address}</p>
      <p className="text-sm break-words text-muted-foreground">{[t(`kind.${kind}`), ...marks].join(' · ')}</p>
      {note !== undefined && <p className="text-sm break-words">{note}</p>}
    </div>
  )
}
