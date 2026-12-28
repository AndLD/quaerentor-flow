'use client'

import {
  type AdminReader,
  ADMIN_READER_STATE,
  changeReaderLanguageSchema,
  OFFERED_LANGUAGES,
  type ReaderBot,
  type ReaderLanguageCode
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SelectField } from '@/components/account/select-field'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { ReaderLinkForm } from './reader-link-form'

const botBody = z.object({ botId: z.uuid() })

/** What the actions of a reader hand back to the list: the reader as they stand now, or that the record is gone. */
export interface ReaderChange {
  readonly changed: (reader: AdminReader) => void
  readonly deleted: (telegramId: string) => void
}

/** Adds an active reader to one of the admin's own bots, with the warning when the bot's language is not the reader's. */
function AddToBot({
  reader,
  bots,
  onChanged
}: {
  reader: AdminReader
  bots: readonly ReaderBot[]
  onChanged: (reader: AdminReader) => void
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const free = bots.filter((bot) => !reader.bots.some((held) => held.id === bot.id))
  const [botId, setBotId] = useState('')
  const chosen = free.find((bot) => bot.id === (botId === '' ? free[0]?.id : botId))
  const form = useApiForm({
    schema: botBody,
    send: ({ botId: id }) =>
      api.PUT('/admin/readers/{telegramId}/bots/{botId}', {
        params: { path: { telegramId: reader.telegramId, botId: id } }
      }),
    onSuccess: (_body, answer) => {
      setBotId('')
      onChanged(answer)
    }
  })
  if (free.length === 0) return <p className="text-sm text-muted-foreground">{t('noBotsToAdd')}</p>
  const nameOf = (code: ReaderLanguageCode): string => t(`languages.${code}`)
  const botLanguage = chosen?.language ?? null
  return (
    <form
      noValidate
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (chosen !== undefined) void form.run({ botId: chosen.id })
      }}
    >
      <SelectField
        name="addBot"
        label={t('chooseBot')}
        value={chosen?.id ?? ''}
        caution={
          botLanguage !== null && botLanguage !== reader.language
            ? t('differs', { bot: nameOf(botLanguage), reader: nameOf(reader.language) })
            : undefined
        }
        onChange={(event) => {
          setBotId(event.target.value)
        }}
      >
        {free.map((bot) => (
          <option key={bot.id} value={bot.id}>
            {bot.name}
          </option>
        ))}
      </SelectField>
      <div>
        <Button type="submit" size="sm" disabled={form.pending}>
          <PendingLabel pending={form.pending} label={t('add')} pendingLabel={t('adding')} />
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** Takes a reader out of one bot, which stops that bot's posts only. */
function TakeOut({
  reader,
  bots,
  onChanged
}: {
  reader: AdminReader
  /** The admin's own bots: a reader is taken out of those alone */
  bots: readonly ReaderBot[]
  onChanged: (reader: AdminReader) => void
}): JSX.Element | null {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: botBody,
    send: ({ botId }) =>
      api.DELETE('/admin/readers/{telegramId}/bots/{botId}', {
        params: { path: { telegramId: reader.telegramId, botId } }
      }),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })
  const own = reader.bots.filter((held) => bots.some((bot) => bot.id === held.id))
  if (own.length === 0) return null
  return (
    <div className="flex flex-wrap gap-2">
      {own.map((bot) => (
        <Button
          key={bot.id}
          type="button"
          size="sm"
          variant="outline"
          className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
          disabled={form.pending}
          onClick={() => {
            void form.run({ botId: bot.id })
          }}
        >
          {t('takeOut', { bot: bot.name })}
        </Button>
      ))}
      <FormFailure failure={form.failure} />
    </div>
  )
}

/** Changes the language of what the service's bot says to a reader without an account; warns where a bot of theirs writes in another. */
function ChangeLanguage({
  reader,
  onChanged
}: {
  reader: AdminReader
  onChanged: (reader: AdminReader) => void
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const [language, setLanguage] = useState<ReaderLanguageCode>(reader.language)
  const form = useApiForm({
    schema: changeReaderLanguageSchema,
    send: (body) =>
      api.PUT('/admin/readers/{telegramId}/language', { params: { path: { telegramId: reader.telegramId } }, body }),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })
  if (reader.languageOfAccount) return <p className="text-sm text-muted-foreground">{t('ofAccount')}</p>
  const nameOf = (code: ReaderLanguageCode): string => t(`languages.${code}`)
  const other = reader.bots.find((bot) => bot.language !== null && bot.language !== language)
  return (
    <form
      noValidate
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ language })
      }}
    >
      <SelectField
        name="language"
        label={t('changeLanguage')}
        value={language}
        caution={
          other?.language != null ? t('differs', { bot: nameOf(other.language), reader: nameOf(language) }) : undefined
        }
        onChange={(event) => {
          setLanguage(event.target.value as ReaderLanguageCode)
        }}
      >
        {OFFERED_LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {nameOf(code)}
          </option>
        ))}
      </SelectField>
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={form.pending || language === reader.language}>
          <PendingLabel pending={form.pending} label={t('saveLanguage')} pendingLabel={t('working')} />
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** Removes a reader after a question, adds a removed one back at once, or deletes the record after a question that says what an old link then does. */
function RemoveAndDelete({ reader, onChange }: { reader: AdminReader; onChange: ReaderChange }): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const params = { params: { path: { telegramId: reader.telegramId } } }
  const nothing = z.object({})
  const remove = useApiForm({
    schema: nothing,
    send: () => api.POST('/admin/readers/{telegramId}/remove', params),
    onSuccess: (_body, answer) => {
      onChange.changed(answer)
    }
  })
  const addBack = useApiForm({
    schema: nothing,
    send: () => api.POST('/admin/readers/{telegramId}/add-back', params),
    onSuccess: (_body, answer) => {
      onChange.changed(answer)
    }
  })
  const erase = useApiForm({
    schema: nothing,
    send: () => api.DELETE('/admin/readers/{telegramId}', params),
    onSuccess: () => {
      onChange.deleted(reader.telegramId)
    }
  })
  return (
    <div className="grid gap-3">
      {reader.state === ADMIN_READER_STATE.Removed ? (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t('removedNote')}</p>
          {reader.stoppedWhileRemoved && <p className="text-sm text-warning-text">{t('addBackStopped')}</p>}
          <div>
            <Button
              size="sm"
              disabled={addBack.pending}
              onClick={() => {
                void addBack.run({})
              }}
            >
              <PendingLabel pending={addBack.pending} label={t('addBack')} pendingLabel={t('working')} />
            </Button>
          </div>
          <FormFailure failure={addBack.failure} />
        </div>
      ) : (
        <ConfirmedAction
          label={t('removeReader')}
          question={t('removeQuestion')}
          confirmLabel={t('removeConfirm')}
          pending={remove.pending}
          failure={remove.failure}
          destructive
          onConfirm={() => {
            void remove.run({})
          }}
        />
      )}
      <ConfirmedAction
        label={t('deleteRecord')}
        question={t('deleteQuestion')}
        confirmLabel={t('deleteConfirm')}
        pending={erase.pending}
        failure={erase.failure}
        destructive
        onConfirm={() => {
          void erase.run({})
        }}
      />
    </div>
  )
}

/**
 * What an admin does with one person of the list (task 27.3): an active reader is added to a bot of the admin's own, taken out of one, given another
 * language, removed or deleted; a removed one is added back; a person who stopped by themselves, or who joined their own chat and pressed Start by no
 * invitation, cannot be brought by an admin, and the page offers the link to copy.
 */
export function ReaderActions({
  reader,
  bots,
  adminLanguage,
  onChange
}: {
  reader: AdminReader
  bots: readonly ReaderBot[]
  adminLanguage: ReaderLanguageCode
  onChange: ReaderChange
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const stoppedOrNone = reader.state === ADMIN_READER_STATE.Stopped || reader.state === ADMIN_READER_STATE.None
  return (
    <div className="grid gap-4 rounded-lg border p-3" data-testid="reader-actions">
      {reader.state === ADMIN_READER_STATE.Active && (
        <>
          <AddToBot reader={reader} bots={bots} onChanged={onChange.changed} />
          <TakeOut reader={reader} bots={bots} onChanged={onChange.changed} />
        </>
      )}
      {reader.state !== ADMIN_READER_STATE.None && <ChangeLanguage reader={reader} onChanged={onChange.changed} />}
      {stoppedOrNone && (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            {t(reader.state === ADMIN_READER_STATE.None ? 'needLinkNone' : 'needLinkStopped')}
          </p>
          <h4 className="text-sm font-medium">{t('copyLinkFor')}</h4>
          <ReaderLinkForm bots={bots} adminLanguage={adminLanguage} initialLanguage={reader.language} />
        </div>
      )}
      {reader.state !== ADMIN_READER_STATE.None && <RemoveAndDelete reader={reader} onChange={onChange} />}
    </div>
  )
}
