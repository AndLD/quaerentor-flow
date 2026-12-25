'use client'

import { SmilePlusIcon } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useEffect, useMemo, useState } from 'react'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { type Locale, localeOf } from '@/i18n/locales'
import {
  type EmojiEntry,
  type EmojiGroup,
  entryOfCharacter,
  loadEmojiGroups,
  searchEmoji,
  SKIN_TONES,
  type SkinTone,
  withTone
} from '@/lib/emoji/emoji-list'
import { readRecentEmoji, readSkinTone, rememberEmoji, rememberSkinTone } from '@/lib/emoji/emoji-memory'
import { cn } from '@/lib/utils'

/** The hand that shows each skin tone on its button. */
const TONE_SAMPLES = ['👋', '👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿'] as const

type Loaded =
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'ready'; readonly groups: readonly EmojiGroup[] }

interface EmojiFieldProps {
  readonly name: string
  readonly label: string
  readonly hint?: string | undefined
  readonly value: string
  readonly onChange: (value: string) => void
}

/**
 * A field for an emoji that takes any short text, as the field of a template always did, with a button beside it that opens a picker of emoji (I-190).
 * A value that is no emoji stays as it is, and the picker only writes the emoji that a person presses.
 */
export function EmojiField({ name, label, hint, value, onChange }: EmojiFieldProps): JSX.Element {
  const t = useTranslations('Bots.emojiPicker')
  const [open, setOpen] = useState(false)
  const choose = (emoji: string): void => {
    onChange(emoji)
    setOpen(false)
  }

  return (
    <TextField
      name={name}
      label={label}
      hint={hint}
      value={value}
      onChange={(event) => {
        onChange(event.target.value)
      }}
      action={
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="icon" aria-label={t('open', { field: label })}>
              <SmilePlusIcon aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label={t('title', { field: label })} className="grid gap-3">
            <EmojiPicker value={value} onChoose={choose} />
          </PopoverContent>
        </Popover>
      }
    />
  )
}

/** The press of an emoji, whose name a screen reader says. */
function EmojiButton({
  character,
  name,
  onChoose
}: {
  character: string
  name: string
  onChoose: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      onClick={onChoose}
      className="flex size-9 items-center justify-center rounded-md text-xl outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span aria-hidden>{character}</span>
    </button>
  )
}

/** What the open panel holds: the search, the skin tone, the emoji used last, the groups and the clearing of the field. */
function EmojiPicker({ value, onChoose }: { value: string; onChoose: (emoji: string) => void }): JSX.Element {
  const t = useTranslations('Bots.emojiPicker')
  const locale = localeOf(useLocale())
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [groupKey, setGroupKey] = useState<string | undefined>(undefined)
  const [tone, setTone] = useState<SkinTone>(readSkinTone)
  const [recent, setRecent] = useState<readonly string[]>(readRecentEmoji)
  const [answer, setAnswer] = useState<
    { readonly locale: Locale; readonly attempt: number; readonly result: Loaded } | undefined
  >(undefined)

  useEffect(() => {
    let current = true
    const settle = (result: Loaded): void => {
      if (current) setAnswer({ locale, attempt, result })
    }
    loadEmojiGroups(locale).then(
      (groups) => {
        settle({ status: 'ready', groups })
      },
      () => {
        settle({ status: 'failed' })
      }
    )
    return () => {
      current = false
    }
  }, [locale, attempt])

  // What the last answer says holds only for the language and the try that it came for
  const loaded = useMemo<Loaded>(
    () => (answer?.locale === locale && answer.attempt === attempt ? answer.result : { status: 'loading' }),
    [answer, locale, attempt]
  )

  const groups = useMemo(() => (loaded.status === 'ready' ? loaded.groups : []), [loaded])
  const found = useMemo(() => searchEmoji(groups, query), [groups, query])
  const searching = query.trim() !== ''
  const group = groups.find((known) => known.key === groupKey) ?? groups[0]

  const pick = (emoji: string): void => {
    setRecent(rememberEmoji(emoji))
    onChoose(emoji)
  }
  const chooseTone = (next: SkinTone): void => {
    setTone(next)
    rememberSkinTone(next)
  }
  const renderEntry = (entry: EmojiEntry): JSX.Element => {
    const character = withTone(entry, tone)
    return (
      <EmojiButton
        key={entry.emoji}
        character={character}
        name={entry.name}
        onChoose={() => {
          pick(character)
        }}
      />
    )
  }

  return (
    <>
      <Input
        type="search"
        aria-label={t('search')}
        placeholder={t('search')}
        value={query}
        autoComplete="off"
        onChange={(event) => {
          setQuery(event.target.value)
        }}
      />
      {loaded.status === 'loading' && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('loading')}
        </p>
      )}
      {loaded.status === 'failed' && (
        <div role="alert" className="grid gap-2 text-sm">
          <p data-selectable className="text-destructive">
            {t('failed')}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setAttempt((count) => count + 1)
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {loaded.status === 'ready' && (
        <>
          <div role="group" aria-label={t('tone.label')} className="flex flex-wrap gap-1">
            {SKIN_TONES.map((option) => (
              <button
                key={option}
                type="button"
                aria-label={t(`tone.${String(option)}`)}
                title={t(`tone.${String(option)}`)}
                aria-pressed={tone === option}
                onClick={() => {
                  chooseTone(option)
                }}
                className={cn(
                  'flex size-8 items-center justify-center rounded-md border text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  tone === option ? 'border-primary bg-accent' : 'border-transparent hover:bg-accent'
                )}
              >
                <span aria-hidden>{TONE_SAMPLES[option]}</span>
              </button>
            ))}
          </div>
          {!searching && recent.length > 0 && (
            <section aria-label={t('recent')} className="grid gap-1">
              <h3 className="text-xs font-medium text-muted-foreground">{t('recent')}</h3>
              <div className="flex flex-wrap">
                {recent.map((character) => (
                  <EmojiButton
                    key={character}
                    character={character}
                    name={entryOfCharacter(groups, character)?.name ?? character}
                    onChoose={() => {
                      pick(character)
                    }}
                  />
                ))}
              </div>
            </section>
          )}
          {!searching && (
            <div role="group" aria-label={t('groups')} className="flex flex-wrap gap-0.5">
              {groups.map((known) => (
                <button
                  key={known.key}
                  type="button"
                  aria-label={known.name}
                  title={known.name}
                  aria-pressed={known === group}
                  onClick={() => {
                    setGroupKey(known.key)
                  }}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-md border text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                    known === group ? 'border-primary bg-accent' : 'border-transparent hover:bg-accent'
                  )}
                >
                  <span aria-hidden>{known.emoji[0]?.emoji}</span>
                </button>
              ))}
            </div>
          )}
          <section aria-label={searching ? t('found') : (group?.name ?? '')} className="grid gap-1">
            {!searching && group !== undefined && (
              <h3 className="text-xs font-medium text-muted-foreground">{group.name}</h3>
            )}
            <div className="flex max-h-56 flex-wrap overflow-y-auto">
              {(searching ? found : (group?.emoji ?? [])).map(renderEntry)}
            </div>
            {searching && found.length === 0 && <p className="text-sm text-muted-foreground">{t('none')}</p>}
          </section>
        </>
      )}
      {value !== '' && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            onChoose('')
          }}
        >
          {t('clear')}
        </Button>
      )}
    </>
  )
}
