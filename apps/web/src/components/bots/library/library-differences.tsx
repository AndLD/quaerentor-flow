import type { LibraryDifference } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** What a bot as it is saved differs in from its snapshot in the bots library (I-199), as a list of the places of the page, in plain words. */
export function LibraryDifferences({ areas }: { areas: readonly LibraryDifference[] }): JSX.Element {
  const t = useTranslations('LibraryDifference')
  return (
    <ul className="list-disc ps-5 text-sm" data-testid="library-differences">
      {areas.map((area) => (
        <li key={area}>{t(area)}</li>
      ))}
    </ul>
  )
}
