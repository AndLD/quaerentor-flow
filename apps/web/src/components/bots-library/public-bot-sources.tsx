import type { PublicBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Fold, TypedAddress } from './public-bot-fold'
import { PublicSourceList } from './public-source-list'

type Settings = PublicBot['settings']
type Source = Settings['searchSources']['sources'][number]

/** One source that the bot searches by: what it is and how it is set, in the words of the author's settings. */
function SourceLine({ source }: { source: Source }): JSX.Element {
  const t = useTranslations('PublicBot.settings.search')
  return (
    <li className="grid gap-1 rounded-lg border p-3" data-testid="public-search-source">
      <p className="font-medium break-words">
        {t(`kind.${source.kind}`)} · {t(source.enabled ? 'on' : 'off')}
      </p>
      <p className="text-sm text-muted-foreground">{t('candidates', { count: source.maxCandidates })}</p>
      {source.kind === 'tavily' && (
        <>
          {source.domains.length > 0 && (
            <p className="text-sm break-words">{t('domains', { domains: source.domains.join(', ') })}</p>
          )}
          {source.language !== undefined && (
            <p className="text-sm">
              {t(source.language.strict ? 'languageStrict' : 'language', { code: source.language.code })}
            </p>
          )}
        </>
      )}
      {source.kind === 'google-news-rss' && (
        <>
          <p className="text-sm break-all">
            {t('edition', { edition: `${source.edition.hl} · ${source.edition.gl} · ${source.edition.ceid}` })}
          </p>
          <TypedAddress address={source.url} />
        </>
      )}
      {source.kind === 'bing-news-rss' && (
        <>
          <p className="text-sm break-all">{t('market', { market: source.market })}</p>
          <TypedAddress address={source.url} />
        </>
      )}
      {source.kind === 'rss' && (
        <ul className="grid gap-1">
          {source.feeds.map((feed) => (
            <li key={feed.url} className="text-sm break-words">
              {feed.domain} · <TypedAddress address={feed.url} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * The sources of the bot's search and what tunes them, folded: the bot's own, less the feeds that its author keeps private, which are neither shown nor
 * counted. The sources of the library that the library knows by a name are its last part, under the heading "Sources" (I-217): a fold inside this one.
 */
export function PublicSearchSources({ settings }: { settings: Settings }): JSX.Element {
  const t = useTranslations('PublicBot.settings.search')
  const library = useTranslations('PublicBot.settings')
  const librarySources = settings.sources
  const { sources, blocked, leaveOutRussia, outlets } = settings.searchSources
  return (
    <Fold id="public-search-sources" title={t('title')}>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      {sources.length > 0 && (
        <ul className="grid gap-2">
          {sources.map((source) => (
            <SourceLine key={source.id} source={source} />
          ))}
        </ul>
      )}
      {blocked.length > 0 && <p className="text-sm break-words">{t('blocked', { sites: blocked.join(', ') })}</p>}
      {leaveOutRussia && <p className="text-sm">{t('leaveOutRussia')}</p>}
      <p className="text-sm break-words text-muted-foreground">
        {t('outlets', { kept: outlets.minKeptRuns, added: outlets.maxAdded })}
        {outlets.neverAdd.length > 0 && ` ${t('neverAdd', { sites: outlets.neverAdd.join(', ') })}`}
      </p>
      <div className="grid gap-2">
        <h3 className="font-medium">{library('sources')}</h3>
        {librarySources.length === 0 ? (
          <p className="text-sm text-muted-foreground">{library('sourcesNone')}</p>
        ) : (
          <PublicSourceList sources={librarySources} />
        )}
      </div>
    </Fold>
  )
}
