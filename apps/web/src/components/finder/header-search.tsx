'use client'

import { ChevronRightIcon, SearchIcon, XIcon } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link, usePathname } from '@/i18n/navigation'
import { LAND_EVENT } from '@/lib/finder/land'
import { piecesOf } from '@/lib/finder/match'
import { suggest, type Suggestion, withBot } from '@/lib/finder/suggest'
import type { FinderAnswer } from '@/lib/finder/types'
import { AREA_PATH } from '@/lib/session/areas'
import { cn } from '@/lib/utils'

/** How long the list that the server sent is trusted before it is asked for again at the next opening, in milliseconds. */
const FRESH_FOR = 30_000

/** The width from which the search stands in the header as a field; below it, an icon opens it over the whole width. */
const FIELD_QUERY = '(min-width: 768px)'

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))

type Loading = 'idle' | 'loading' | 'failed'

/** The name of a suggestion, with the matched part marked. */
function Name({ suggestion }: { suggestion: Suggestion }): JSX.Element {
  return (
    <span className="font-medium wrap-anywhere">
      {piecesOf(suggestion.name, suggestion.marks).map((piece, index) =>
        piece.marked ? (
          <mark key={index} className="rounded-xs bg-primary/20 text-inherit">
            {piece.text}
          </mark>
        ) : (
          <span key={index}>{piece.text}</span>
        )
      )}
    </span>
  )
}

/**
 * The search of the header of the cabinet and of the admin area (I-246): pages and settings by a word, as suggestions that are links with anchors.
 * The list comes once from the server, which cut it to what the user may open, and is matched here, so that what is typed is neither sent nor kept.
 * A combobox for a keyboard and a screen reader; below 768 pixels an icon that opens it over the whole width.
 */
export function HeaderSearch({ area }: { area: typeof AREA_PATH.Cabinet | typeof AREA_PATH.Admin }): JSX.Element {
  const t = useTranslations('FinderUi')
  const locale = useLocale()
  const pathname = usePathname()
  const id = useId()
  const listId = `${id}-list`
  const input = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(false)
  const [phone, setPhone] = useState(false)
  const [active, setActive] = useState(0)
  const [answer, setAnswer] = useState<FinderAnswer | null>(null)
  const [loading, setLoading] = useState<Loading>('idle')
  const [choosing, setChoosing] = useState<Suggestion | null>(null)
  const loadedAt = useRef(0)
  const asking = useRef(false)

  const openBot = useMemo(() => {
    const found = /^\/app\/bots\/([^/]+)/.exec(pathname)
    return found?.[1] ?? null
  }, [pathname])

  const load = useCallback(async (): Promise<void> => {
    if (asking.current || (answer !== null && Date.now() - loadedAt.current < FRESH_FOR)) return
    asking.current = true
    setLoading('loading')
    try {
      const response = await fetch(`/${locale}${area}/finder`, { cache: 'no-store', credentials: 'same-origin' })
      if (!response.ok) throw new Error('The list of the search was not given')
      setAnswer((await response.json()) as FinderAnswer)
      loadedAt.current = Date.now()
      setLoading('idle')
    } catch {
      setLoading('failed')
    } finally {
      asking.current = false
    }
  }, [answer, area, locale])

  const suggestions = useMemo(
    () => (answer === null ? [] : suggest(answer, query, openBot, t('bots'))),
    [answer, query, openBot, t]
  )
  const choices = choosing === null ? [] : choosing.choose
  const typed = query.trim() !== ''
  const rows = choosing === null ? suggestions.length : choices.length
  const optionId = (index: number): string => `${id}-option-${String(index)}`

  const close = useCallback((): void => {
    setShown(false)
    setQuery('')
    setChoosing(null)
    setActive(0)
    setPhone(false)
  }, [])

  // `/` and Ctrl or ⌘ + K open the search, unless a field is being typed in
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target)
      const chord = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey
      if (!slash && !chord) return
      event.preventDefault()
      if (window.matchMedia(FIELD_QUERY).matches) input.current?.focus()
      else setPhone(true)
      void load()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [load])

  useEffect(() => {
    if (phone) input.current?.focus()
  }, [phone])

  const choose = (suggestion: Suggestion): void => {
    if (suggestion.href === null) {
      setChoosing(suggestion)
      setActive(0)
      return
    }
    close()
    // The address changes with the link; the anchor is landed on once the page is there
    window.setTimeout(() => {
      window.dispatchEvent(new Event(LAND_EVENT))
    }, 0)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (choosing !== null) {
        setChoosing(null)
        setActive(0)
      } else {
        const wasPhone = phone
        close()
        if (wasPhone) opener.current?.focus()
      }
      return
    }
    if (!shown || rows === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((active + (event.key === 'ArrowDown' ? 1 : rows - 1)) % rows)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      document.getElementById(optionId(active))?.click()
    }
  }

  const status = !typed
    ? ''
    : loading === 'failed'
      ? t('failed')
      : loading === 'loading' && answer === null
        ? t('loading')
        : choosing !== null
          ? t('count', { count: choices.length })
          : suggestions.length === 0
            ? t('none')
            : t('count', { count: suggestions.length })
  const listOpen = shown && typed

  return (
    <>
      <Button
        ref={opener}
        variant="outline"
        size="icon"
        className="md:hidden"
        aria-label={t('open')}
        onClick={() => {
          setPhone(true)
          void load()
        }}
      >
        <SearchIcon />
      </Button>
      <div
        ref={box}
        className={cn(
          phone ? 'fixed inset-x-0 top-0 z-50 flex items-start gap-2 border-b bg-background p-2' : 'hidden md:block'
        )}
        onBlur={(event) => {
          if (!box.current?.contains(event.relatedTarget)) {
            setShown(false)
            if (phone) close()
          }
        }}
      >
        <div className={cn('relative', phone ? 'min-w-0 flex-1' : 'w-44 lg:w-56')}>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground"
          />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label={t('label')}
            aria-expanded={listOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={listOpen && rows > 0 ? optionId(active) : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder={t('placeholder')}
            title={t('hint')}
            value={query}
            className="h-9 w-full rounded-md border bg-background pr-2 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onFocus={() => {
              setShown(true)
              void load()
            }}
            onChange={(event) => {
              setQuery(event.target.value)
              setShown(true)
              setChoosing(null)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
          />
          <div aria-live="polite" data-testid="finder-status" className="sr-only">
            {status}
          </div>
          <ul
            id={listId}
            role="listbox"
            aria-label={choosing === null ? t('label') : t('chooseBot')}
            hidden={!listOpen}
            className="absolute inset-x-0 top-full z-50 mt-1 grid max-h-[70dvh] gap-0.5 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md md:min-w-80"
          >
            {listOpen && choosing !== null && (
              <li role="presentation" className="px-2 pt-1 text-xs font-medium text-muted-foreground">
                {t('chooseBot')}
              </li>
            )}
            {listOpen &&
              choosing === null &&
              suggestions.map((suggestion, index) => {
                const className = cn(
                  'flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-sm',
                  index === active && 'bg-accent text-accent-foreground'
                )
                const body = (
                  <>
                    <span className="grid min-w-0 gap-0.5">
                      <Name suggestion={suggestion} />
                      <span className="text-xs text-muted-foreground wrap-anywhere">{suggestion.trail.join(', ')}</span>
                    </span>
                    {suggestion.href === null && <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />}
                  </>
                )
                return (
                  <li key={suggestion.key} role="presentation">
                    {suggestion.href === null ? (
                      <button
                        type="button"
                        role="option"
                        id={optionId(index)}
                        aria-selected={index === active}
                        tabIndex={-1}
                        className={className}
                        onClick={() => {
                          choose(suggestion)
                        }}
                      >
                        {body}
                      </button>
                    ) : (
                      <Link
                        href={suggestion.href}
                        role="option"
                        id={optionId(index)}
                        aria-selected={index === active}
                        tabIndex={-1}
                        className={className}
                        onClick={() => {
                          choose(suggestion)
                        }}
                      >
                        {body}
                      </Link>
                    )}
                  </li>
                )
              })}
            {listOpen &&
              choosing !== null &&
              choices.map((bot, index) => (
                <li key={bot.id} role="presentation">
                  <Link
                    href={withBot(choosing.template, bot.id)}
                    role="option"
                    id={optionId(index)}
                    aria-selected={index === active}
                    tabIndex={-1}
                    className={cn(
                      'flex w-full rounded-sm px-2 py-1.5 text-left text-sm font-medium wrap-anywhere',
                      index === active && 'bg-accent text-accent-foreground'
                    )}
                    onClick={() => {
                      close()
                      window.setTimeout(() => {
                        window.dispatchEvent(new Event(LAND_EVENT))
                      }, 0)
                    }}
                  >
                    {bot.name}
                  </Link>
                </li>
              ))}
            {listOpen && choosing === null && suggestions.length === 0 && (
              <li role="presentation" className="px-2 py-1.5 text-sm text-muted-foreground">
                {loading === 'failed'
                  ? t('failed')
                  : loading === 'loading' && answer === null
                    ? t('loading')
                    : t('none')}
              </li>
            )}
          </ul>
        </div>
        {phone && (
          <Button
            variant="outline"
            size="icon"
            aria-label={t('close')}
            onClick={() => {
              close()
              opener.current?.focus()
            }}
          >
            <XIcon />
          </Button>
        )}
      </div>
    </>
  )
}
