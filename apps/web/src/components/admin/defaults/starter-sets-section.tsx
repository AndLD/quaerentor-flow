'use client'

import {
  type BotLanguage,
  offeredLanguages,
  type StarterCandidate,
  type StarterEntry,
  type StarterSearch,
  type StarterSet,
  type StarterSets,
  starterLanguagesSchema,
  starterOrderSchema,
  starterSearchSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const ORDER = z.object({ language: z.string(), entries: starterOrderSchema.shape.entries })
const SOURCE = z.object({ sourceId: z.uuid(), languages: starterLanguagesSchema.shape.languages })

/** One source of a set: its name and address, whether a new bot is given it now, and the buttons that move it or take it out. */
function EntryRow({
  entry,
  first,
  last,
  disabled,
  onMove,
  onRemove
}: {
  entry: StarterEntry
  first: boolean
  last: boolean
  disabled: boolean
  onMove: (to: number) => void
  onRemove: () => void
}): JSX.Element {
  const t = useTranslations('AdminDefaults.starterSets')
  return (
    <li className="grid gap-2 rounded-md border p-3">
      <div className="min-w-0">
        <p className="font-medium break-words">{entry.name}</p>
        <p className="text-sm text-muted-foreground break-all">{entry.address}</p>
        {!entry.given && <p className="text-sm text-destructive">{t('notGiven')}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled || first}
          aria-label={t('up', { name: entry.name })}
          onClick={() => {
            onMove(-1)
          }}
        >
          {t('upShort')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled || last}
          aria-label={t('down', { name: entry.name })}
          onClick={() => {
            onMove(1)
          }}
        >
          {t('downShort')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          aria-label={t('remove', { name: entry.name })}
          onClick={onRemove}
        >
          {t('removeShort')}
        </Button>
      </div>
    </li>
  )
}

/** The set of one language: its sources in the order a new bot is given them, each moved or taken out, saved at once. */
function LanguageSet({ set, max, onChanged }: { set: StarterSet; max: number; onChanged: () => void }): JSX.Element {
  const t = useTranslations('AdminDefaults.starterSets')
  const [api] = useState(() => createApiClient())
  const order = useApiForm({
    schema: ORDER,
    send: ({ language, entries }) =>
      api.PUT('/admin/defaults/starter-sets/{language}', { params: { path: { language } }, body: { entries } }),
    onSuccess: onChanged
  })
  const change = (entries: readonly StarterEntry[]): void => {
    void order.run({ language: set.language, entries: entries.map(({ id }) => id) })
  }
  const name = t(`languages.${set.language}`)
  return (
    <section
      id={`starter-set-${set.language}`}
      aria-labelledby={`starter-set-${set.language}-title`}
      className="grid gap-2 rounded-xl border bg-card p-4"
    >
      <h4 id={`starter-set-${set.language}-title`} className="font-medium">
        {t('setTitle', { language: name, count: set.entries.length, max })}
      </h4>
      {set.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="grid gap-2" aria-label={t('setList', { language: name })}>
          {set.entries.map((entry, index) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              first={index === 0}
              last={index === set.entries.length - 1}
              disabled={order.pending}
              onMove={(by) => {
                const next = [...set.entries]
                next.splice(index + by, 0, ...next.splice(index, 1))
                change(next)
              }}
              onRemove={() => {
                change(set.entries.filter(({ id }) => id !== entry.id))
              }}
            />
          ))}
        </ul>
      )}
      <FormFailure failure={order.failure} />
    </section>
  )
}

/** A source that may be added, with a box for each language: the languages whose sets it stands in. */
function CandidateRow({
  candidate,
  full,
  onChanged
}: {
  candidate: StarterCandidate
  full: ReadonlySet<BotLanguage>
  onChanged: () => void
}): JSX.Element {
  const t = useTranslations('AdminDefaults.starterSets')
  const id = useId()
  const [api] = useState(() => createApiClient())
  const [languages, setLanguages] = useState<readonly BotLanguage[]>(candidate.languages)
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: SOURCE,
    send: ({ sourceId, languages: chosen }) =>
      api.PUT('/admin/defaults/starter-sets/sources/{sourceId}', {
        params: { path: { sourceId } },
        body: { languages: chosen }
      }),
    onSuccess: () => {
      setSaved(true)
      onChanged()
    }
  })
  return (
    <li className="grid gap-3 rounded-md border p-3">
      <div className="min-w-0">
        <p className="font-medium break-words">{candidate.name}</p>
        <p className="text-sm text-muted-foreground break-all">{candidate.address}</p>
      </div>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">{t('languagesOf', { name: candidate.name })}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {offeredLanguages().map((language) => {
            const standing = candidate.languages.includes(language)
            const joinable = standing || !full.has(language)
            return (
              <div key={language} className="flex items-center gap-2">
                <Checkbox
                  id={`${id}-${language}`}
                  checked={languages.includes(language)}
                  disabled={!joinable}
                  onCheckedChange={(checked) => {
                    setSaved(false)
                    setLanguages(
                      checked === true ? [...languages, language] : languages.filter((held) => held !== language)
                    )
                  }}
                />
                <Label htmlFor={`${id}-${language}`}>{t(`languages.${language}`)}</Label>
              </div>
            )
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          disabled={form.pending}
          aria-label={t('saveSource', { name: candidate.name })}
          onClick={() => {
            setSaved(false)
            void form.run({ sourceId: candidate.id, languages })
          }}
        >
          {t('saveSourceShort')}
        </Button>
        {saved && <p role="status">{t('saved')}</p>}
      </div>
      <FormFailure failure={form.failure} />
    </li>
  )
}

/**
 * The starter sets of sources (28.9): for each language of the posts, the sources of the library that a new bot in that language is given. Empty until an admin
 * fills them; a change works from the next new bot, and the server holds the rules (only an approved source, up to the most), which the page only shows.
 */
export function StarterSetsSection({ first }: { first: StarterSets }): JSX.Element {
  const t = useTranslations('AdminDefaults.starterSets')
  const router = useRouter()
  const id = useId()
  const [api] = useState(() => createApiClient())
  const [sets, setSets] = useState<StarterSets>(first)
  const [search, setSearch] = useState('')
  const [candidates, setCandidates] = useState<readonly StarterCandidate[] | null>(null)
  const [asked, setAsked] = useState<StarterSearch>({})
  const find = useApiForm({
    schema: starterSearchSchema,
    send: (body) => api.POST('/admin/defaults/starter-sets/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body)
      setCandidates(answer.candidates)
    }
  })
  const full = new Set(sets.sets.filter(({ entries }) => entries.length >= sets.max).map(({ language }) => language))
  /** A change was saved: the sets are read again, and so is the search, whose boxes show where each source stands. */
  const changed = (): void => {
    void api.GET('/admin/defaults/starter-sets').then(
      ({ data }) => {
        if (data !== undefined) setSets(data)
      },
      () => undefined
    )
    if (candidates !== null) void find.run(asked)
    router.refresh()
  }
  return (
    <section id="starter-sets" aria-labelledby={`${id}-title`} className="grid scroll-mt-4 gap-4 rounded-xl border p-4">
      <h3 id={`${id}-title`} className="text-base font-semibold">
        {t('title')}
      </h3>
      <p className="text-muted-foreground">{t('lead')}</p>
      <form
        noValidate
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void find.run({ ...(search.trim() !== '' && { search }) })
        }}
      >
        <Label htmlFor={`${id}-search`}>{t('find')}</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`${id}-search`}
            value={search}
            maxLength={100}
            className="min-w-0 flex-1"
            onChange={(event) => {
              setSearch(event.target.value)
            }}
          />
          <SubmitButton pending={find.pending} label={t('search')} pendingLabel={t('searching')} />
        </div>
        <p className="text-sm text-muted-foreground">{t('findHint')}</p>
        <FormFailure failure={find.failure} />
      </form>
      {candidates !== null && candidates.length === 0 && <p className="text-sm">{t('noCandidates')}</p>}
      {candidates !== null && candidates.length > 0 && (
        <ul className="grid gap-3" aria-label={t('candidates')}>
          {candidates.map((candidate) => (
            <CandidateRow key={candidate.id} candidate={candidate} full={full} onChanged={changed} />
          ))}
        </ul>
      )}
      <div className="grid gap-3">
        {sets.sets.map((set) => (
          <LanguageSet key={set.language} set={set} max={sets.max} onChanged={changed} />
        ))}
      </div>
    </section>
  )
}
