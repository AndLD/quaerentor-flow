import type { PublicBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

type Source = PublicBot['settings']['sources'][number]

/** How many sources a public page shows before the rest are folded behind "+ N" (I-215). */
export const SOURCES_SHOWN = 3

/** The look of the text that opens and closes the rest of the list: underlined, with no triangle, so that it looks like a link, which it is for a reader's eye and a keyboard. */
const TOGGLE =
  'w-fit cursor-pointer list-none py-1 text-sm underline underline-offset-4 [&::-webkit-details-marker]:hidden'

function SourceItem({ source }: { source: Source }): JSX.Element {
  const t = useTranslations('PublicBot.settings')
  return (
    <li className="grid gap-0.5 rounded-lg border p-3">
      <p className="font-medium break-words">{source.name}</p>
      <p className="text-sm break-all text-muted-foreground">
        {t(`kind.${source.kind}`)} · {source.address}
      </p>
    </li>
  )
}

/**
 * The sources of a public bot (I-215): the first three, and the rest behind an underlined "+ N" that rolls the whole list down; "Show fewer", under
 * the list, rolls it up again. It is one native `details` and no script of ours: the hidden sources are in the page (a search engine and a browser with
 * no script reach them), and the text that presses stays in one place and keeps the focus, whichever way the list goes. `everything` shows the whole list
 * with no fold, for the admin's preview, by which an update is reviewed: nobody approves a source that they did not see.
 */
export function PublicSourceList({
  sources,
  everything = false
}: {
  sources: readonly Source[]
  everything?: boolean
}): JSX.Element {
  const t = useTranslations('PublicBot.settings')
  const shown = everything ? sources : sources.slice(0, SOURCES_SHOWN)
  const rest = everything ? [] : sources.slice(SOURCES_SHOWN)
  return (
    <div className="grid gap-2" data-testid="public-sources">
      <ul className="grid gap-2">
        {shown.map((source, index) => (
          <SourceItem key={`${source.address}-${String(index)}`} source={source} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="roll-details group" data-testid="public-sources-more">
          <summary className={TOGGLE}>
            <span className="group-open:hidden">
              + {rest.length}
              <span className="sr-only">: {t('sourcesMore')}</span>
            </span>
            <span className="hidden group-open:inline">{t('sourcesFewer')}</span>
          </summary>
          <ul className="grid gap-2">
            {rest.map((source, index) => (
              <SourceItem key={`${source.address}-${String(index + SOURCES_SHOWN)}`} source={source} />
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
