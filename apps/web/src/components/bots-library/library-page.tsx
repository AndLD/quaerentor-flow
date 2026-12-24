import { BOT_LANGUAGE, LIBRARY_ORDER, type LibraryPage as LibraryAnswer } from '@quaerentor/contracts'
import { SearchIcon } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LOCALE_NAMES } from '@/i18n/locales'
import { Link } from '@/i18n/navigation'
import {
  DEFAULT_ORDER,
  type LibraryState,
  LIBRARY_PARAM,
  isFiltered,
  libraryHref,
  withTagToggled
} from '@/lib/bots-library/library-query'
import { cn } from '@/lib/utils'
import type { LikeViewer } from '@/lib/bots-library/likes'
import { thumbOf } from '@/lib/bots-library/likes'
import { BotCard } from './bot-card'
import { LIKE_PLACE, LikeControl } from './like-control'

const chip = (active: boolean): string =>
  cn(
    'inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1 text-sm break-all underline-offset-4 hover:underline',
    active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background'
  )

/** One choice of a filter: a link that makes the choice (or takes it away), so that the page works with no script and the address holds the choice. */
function Choice({ href, active, children }: { href: string; active: boolean; children: ReactNode }): JSX.Element {
  return (
    <Link href={href} className={chip(active)} aria-current={active ? 'true' : undefined} scroll={false}>
      {children}
    </Link>
  )
}

/** The search: a field and a button with a search icon, over the name, the description and the tags; the other choices are kept in hidden fields. */
function SearchForm({ state }: { state: LibraryState }): JSX.Element {
  const t = useTranslations('BotsLibrary')
  const locale = useLocale()
  return (
    <form
      action={`/${locale}/bots-library`}
      method="get"
      role="search"
      aria-label={t('search.label')}
      className="flex gap-2"
    >
      <Input
        type="search"
        name={LIBRARY_PARAM.Text}
        defaultValue={state.text}
        maxLength={100}
        aria-label={t('search.label')}
        placeholder={t('search.placeholder')}
        className="min-w-0 flex-1"
      />
      {state.tags.map((tag) => (
        <input key={tag} type="hidden" name={LIBRARY_PARAM.Tag} value={tag} />
      ))}
      {state.language !== undefined && <input type="hidden" name={LIBRARY_PARAM.Language} value={state.language} />}
      {state.order !== DEFAULT_ORDER && <input type="hidden" name={LIBRARY_PARAM.Order} value={state.order} />}
      <Button type="submit" size="icon" aria-label={t('search.button')} title={t('search.button')}>
        <SearchIcon aria-hidden="true" />
      </Button>
    </form>
  )
}

/** The filters and the order: each a row of choices. */
function Filters({ answer, state }: { answer: LibraryAnswer; state: LibraryState }): JSX.Element {
  const t = useTranslations('BotsLibrary')
  // A tag that was chosen stays on the list even when no bot of the search has it
  const tags = [
    ...answer.tags,
    ...state.tags.filter((chosen) => !answer.tags.some(({ tag }) => tag === chosen)).map((tag) => ({ tag, count: 0 }))
  ]
  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t('filters.label')}>
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">{t('filters.order')}</h2>
        <div className="flex flex-wrap gap-2">
          {Object.values(LIBRARY_ORDER).map((order) => (
            <Choice key={order} href={libraryHref(state, { order })} active={state.order === order}>
              {t(`order.${order}`)}
            </Choice>
          ))}
        </div>
      </div>
      {(answer.languages.length > 0 || state.language !== undefined) && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">{t('filters.language')}</h2>
          <div className="flex flex-wrap gap-2">
            <Choice href={libraryHref(state, { language: undefined })} active={state.language === undefined}>
              {t('filters.anyLanguage')}
            </Choice>
            {Object.values(BOT_LANGUAGE)
              .filter(
                (language) =>
                  language === state.language || answer.languages.some((known) => known.language === language)
              )
              .map((language) => (
                <Choice
                  key={language}
                  href={libraryHref(state, { language: state.language === language ? undefined : language })}
                  active={state.language === language}
                >
                  <span lang={language}>{LOCALE_NAMES[language]}</span>
                </Choice>
              ))}
          </div>
        </div>
      )}
      {tags.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">{t('filters.tags')}</h2>
          <ul className="flex flex-wrap gap-2">
            {tags.map(({ tag, count }) => (
              <li key={tag}>
                <Choice href={libraryHref(state, withTagToggled(state, tag))} active={state.tags.includes(tag)}>
                  {tag}
                  {count > 0 && <span className="text-xs opacity-70">{count}</span>}
                </Choice>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The way through the pages: the previous one and the next one, with where the visitor is. */
function Pages({ answer, state }: { answer: LibraryAnswer; state: LibraryState }): JSX.Element | null {
  const t = useTranslations('BotsLibrary')
  const pages = Math.max(1, Math.ceil(answer.total / answer.pageSize))
  if (pages === 1) return null
  return (
    <nav aria-label={t('pagination.label')} className="flex flex-wrap items-center justify-between gap-3">
      {answer.page > 1 ? (
        <Button asChild variant="outline">
          <Link href={libraryHref(state, { page: answer.page - 1 })} rel="prev">
            {t('pagination.previous')}
          </Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground">{t('pagination.status', { page: answer.page, pages })}</span>
      {answer.page < pages ? (
        <Button asChild variant="outline">
          <Link href={libraryHref(state, { page: answer.page + 1 })} rel="next">
            {t('pagination.next')}
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  )
}

/**
 * The public page of the bots library (task 25.3): a search, the filters and the order, and the bots as a grid of cards, the promoted ones first.
 * It is all links and one form that read the address, so that a choice can be shared and the way back keeps it. An empty library and a search with
 * no result say so and lead on.
 */
export function LibraryPage({
  answer,
  state,
  viewer
}: {
  answer: LibraryAnswer
  state: LibraryState
  /** What the viewer liked among the cards (task 25.5); a visitor is led to the sign-in from the thumb. */
  viewer: LikeViewer
}): JSX.Element {
  const t = useTranslations('BotsLibrary')
  const filtered = isFiltered(state)
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="max-w-prose text-muted-foreground">{t('lead')}</p>
      </header>
      <SearchForm state={state} />
      <Filters answer={answer} state={state} />
      {answer.total === 0 ? (
        <section
          className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6"
          data-testid="library-empty"
        >
          <h2 className="text-lg font-semibold">{filtered ? t('none.title') : t('empty.title')}</h2>
          <p className="text-muted-foreground">{filtered ? t('none.text') : t('empty.text')}</p>
          <Button asChild variant={filtered ? 'outline' : 'default'}>
            {filtered ? (
              <Link href={libraryHref({ ...state, text: '', tags: [], language: undefined })}>{t('none.action')}</Link>
            ) : (
              <Link href="/app">{t('empty.action')}</Link>
            )}
          </Button>
        </section>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" data-testid="library-count" role="status">
            {t('found', { count: answer.total })}
          </p>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {answer.cards.map((bot) => (
              <li key={bot.id} className="min-w-0">
                <BotCard
                  bot={bot}
                  likeAction={
                    <LikeControl
                      botId={bot.id}
                      name={bot.name}
                      likes={bot.likes}
                      {...thumbOf(viewer, bot.id)}
                      place={LIKE_PLACE.Card}
                      next={libraryHref(state, { page: answer.page })}
                    />
                  }
                />
              </li>
            ))}
          </ul>
          <Pages answer={answer} state={state} />
        </>
      )}
    </div>
  )
}
