'use client'

import { type AdminLibraryEntry, editLibraryEntrySchema, LIBRARY_KIND, type LibraryTags } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The fields of the form hold text: the topics are one line of names between commas, and a tag that is empty is none. */
const topicsOf = (text: string): string[] =>
  text
    .split(',')
    .map((topic) => topic.trim())
    .filter((topic) => topic !== '')

const orNone = (text: string): string | null => (text.trim() === '' ? null : text.trim())

/** The edit of an entry: its name, its address (not an outlet's) and its tags; what the admin did not change is not sent. */
export function LibraryEntryEditor({
  entry,
  onSaved,
  onCancel
}: {
  entry: AdminLibraryEntry
  onSaved: (entry: AdminLibraryEntry) => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('AdminLibrary')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState(entry.name)
  const [address, setAddress] = useState(entry.address)
  const [topics, setTopics] = useState(entry.tags?.topics.join(', ') ?? '')
  const [country, setCountry] = useState(entry.tags?.country ?? '')
  const [language, setLanguage] = useState(entry.tags?.language ?? '')
  const [content, setContent] = useState(entry.tags?.content ?? '')
  const saved = useApiForm({
    schema: editLibraryEntrySchema,
    send: (body) => api.PUT('/admin/library/{entryId}', { params: { path: { entryId: entry.id } }, body }),
    onSuccess: (_body, answer) => {
      onSaved(answer)
    }
  })
  const tags: LibraryTags = {
    topics: topicsOf(topics),
    country: orNone(country),
    language: orNone(language),
    content: orNone(content)
  }
  const before = entry.tags
  const tagsChanged =
    tags.topics.join(',') !== (before?.topics.join(',') ?? '') ||
    tags.country !== (before?.country ?? null) ||
    tags.language !== (before?.language ?? null) ||
    tags.content !== (before?.content ?? null)
  const invalid = (field: string): string | undefined => (saved.invalid.includes(field) ? t('invalidField') : undefined)
  return (
    <form
      noValidate
      aria-label={t('editFormOf', { address: entry.address })}
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const change = {
          ...(name.trim() !== entry.name && { name }),
          ...(address.trim() !== entry.address && { address }),
          ...(tagsChanged && { tags })
        }
        // Nothing was changed: there is nothing to send, and the form closes
        if (Object.keys(change).length === 0) onCancel()
        else void saved.run(change)
      }}
    >
      <TextField
        name={`name-${entry.id}`}
        label={t('nameLabel')}
        autoComplete="off"
        value={name}
        error={invalid('name')}
        onChange={(event) => {
          setName(event.target.value)
        }}
      />
      {entry.kind !== LIBRARY_KIND.Outlet && (
        <TextField
          name={`address-${entry.id}`}
          label={t('addressLabel')}
          hint={entry.kind === LIBRARY_KIND.Feed ? t('feedAddressHint') : t('domainAddressHint')}
          autoComplete="off"
          value={address}
          error={invalid('address')}
          onChange={(event) => {
            setAddress(event.target.value)
          }}
        />
      )}
      <TextField
        name={`topics-${entry.id}`}
        label={t('topicsLabel')}
        hint={t('topicsHint')}
        autoComplete="off"
        value={topics}
        error={invalid('tags')}
        onChange={(event) => {
          setTopics(event.target.value)
        }}
      />
      <TextField
        name={`country-${entry.id}`}
        label={t('countryLabel')}
        autoComplete="off"
        value={country}
        onChange={(event) => {
          setCountry(event.target.value)
        }}
      />
      <TextField
        name={`language-${entry.id}`}
        label={t('languageLabel')}
        autoComplete="off"
        value={language}
        onChange={(event) => {
          setLanguage(event.target.value)
        }}
      />
      <TextField
        name={`content-${entry.id}`}
        label={t('contentLabel')}
        autoComplete="off"
        value={content}
        onChange={(event) => {
          setContent(event.target.value)
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={saved.pending}>
          <PendingLabel pending={saved.pending} label={t('save')} pendingLabel={t('working')} />
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
      <FormFailure failure={saved.failure} />
    </form>
  )
}
