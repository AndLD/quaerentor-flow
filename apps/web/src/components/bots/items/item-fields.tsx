import {
  FIXED_ITEM_KIND,
  MAX_TESTED_REQUESTS,
  type RequestSecretStatus,
  type Source,
  WEEKDAY
} from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { CheckField } from '@/components/account/check-field'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { EmojiField } from '@/components/bots/emoji-field'
import { Button } from '@/components/ui/button'
import { addressOf, lineOfField, lineOfRequest } from '@/lib/bots/item-lines'
import { type ItemDraft, newField, newRequest, type SecretValues } from '@/lib/bots/items-draft'
import { FieldFields } from './field-fields'
import { ItemLine } from './item-line'
import { RequestFields } from './request-fields'
import { RequestTest } from './request-test'
import type { PartError } from './use-item-errors'

/** The first Monday of 2024, from which the weekdays' names are read. */
const MONDAY = Date.UTC(2024, 0, 1)
const DAY_MS = 24 * 60 * 60 * 1000

const toggled = <Value,>(values: readonly Value[], value: Value, on: boolean): Value[] =>
  on ? [...values, value] : values.filter((one) => one !== value)

interface ItemProps {
  readonly botId: string
  readonly item: ItemDraft
  readonly sources: readonly Source[]
  readonly secrets: readonly RequestSecretStatus[]
  readonly typed: SecretValues
  readonly onSecretSaved: (status: RequestSecretStatus) => void
  readonly errorsOf: (place: string) => PartError
  readonly onType: (name: string, value: string) => void
  readonly onChange: (item: ItemDraft) => void
  /** The line of the item whose form is open (one at a time), the lines that hold a problem, and the way to open one or close it. */
  readonly opened: string | undefined
  readonly invalid: ReadonlySet<string>
  readonly onOpen: (line: string | undefined) => void
}

/** How an item filled by requests is read: its link and its requests, with their test. */
function ApiFields({
  botId,
  item,
  secrets,
  typed,
  errorsOf,
  onType,
  onSecretSaved,
  onChange,
  opened,
  invalid,
  onOpen
}: ItemProps): JSX.Element {
  const t = useTranslations('Bots.items')
  const errorOf = errorsOf(item.key)
  return (
    <>
      <TextField
        name="link"
        type="url"
        label={t('link')}
        hint={t('linkHint')}
        value={item.link}
        error={errorOf('link')}
        onChange={(event) => {
          onChange({ ...item, link: event.target.value })
        }}
      />
      <TextField
        name="label"
        label={t('label')}
        hint={t('labelHint')}
        value={item.label}
        error={errorOf('label')}
        onChange={(event) => {
          onChange({ ...item, label: event.target.value })
        }}
      />
      {item.requests.map((request, index) => {
        const line = lineOfRequest(request)
        const number = index + 1
        return (
          <ItemLine
            key={request.id}
            label={t('requestLine', {
              number,
              method: request.method,
              address: addressOf(request.url) || t('requestNoAddress')
            })}
            editLabel={t('editRequest', { number })}
            removeLabel={t('removeRequest', { number })}
            removeAsk={t('removeRequestAsk', { number })}
            removable={item.requests.length > 1}
            invalid={invalid.has(line)}
            open={opened === line}
            onToggle={() => {
              onOpen(opened === line ? undefined : line)
            }}
            onRemove={() => {
              onChange({ ...item, requests: item.requests.filter((one) => one.id !== request.id) })
            }}
          >
            <RequestFields
              botId={botId}
              request={request}
              saved={secrets}
              typed={typed}
              onSaved={onSecretSaved}
              errorOf={errorsOf(`${item.key}.requests.${String(index)}`)}
              onType={onType}
              onChange={(changed) => {
                onChange({ ...item, requests: item.requests.map((one) => (one.id === changed.id ? changed : one)) })
              }}
            />
          </ItemLine>
        )
      })}
      {item.requests.length < MAX_TESTED_REQUESTS && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => {
            const request = newRequest()
            onChange({ ...item, requests: [...item.requests, request] })
            onOpen(lineOfRequest(request))
          }}
        >
          {t('addRequest')}
        </Button>
      )}
      <RequestTest botId={botId} item={item} typed={typed} />
    </>
  )
}

/** What an item filled from a search searches for. */
function SearchFields({ item, sources, errorsOf, onChange }: ItemProps): JSX.Element {
  const t = useTranslations('Bots.items')
  const sourceName = useTranslations('Bots.criteria.source')
  const errorOf = errorsOf(item.key)
  const input = (name: 'query' | 'description' | 'lookBackHours'): JSX.Element => (
    <TextField
      name={name}
      label={t(name === 'query' ? 'searchQuery' : name === 'description' ? 'searchDescription' : name)}
      value={item[name]}
      error={errorOf(name)}
      onChange={(event) => {
        onChange({ ...item, [name]: event.target.value })
      }}
    />
  )
  return (
    <>
      {input('query')}
      {input('description')}
      {input('lookBackHours')}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t('sources')}</legend>
        {sources.map((source) => (
          <CheckField
            key={source.id}
            label={sourceName(source.kind)}
            checked={item.sources.includes(source.id)}
            onChange={(on) => {
              onChange({ ...item, sources: toggled(item.sources, source.id, on) })
            }}
          />
        ))}
        <p className="text-sm text-muted-foreground">{t('sourcesHint')}</p>
      </fieldset>
    </>
  )
}

/** One fixed item: what it shows, where it stands, and how it is filled. */
export function ItemFields(props: ItemProps): JSX.Element {
  const { item, errorsOf, onChange, opened, invalid, onOpen } = props
  const t = useTranslations('Bots.items')
  const locale = useLocale()
  const dayName = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' })
  const errorOf = errorsOf(item.key)
  return (
    <>
      <TextField
        name="text"
        label={t('text')}
        hint={t('textHint')}
        value={item.text}
        error={errorOf('text')}
        onChange={(event) => {
          onChange({ ...item, text: event.target.value })
        }}
      />
      <TextAreaField
        name="subject"
        label={t('subject')}
        hint={t('subjectHint')}
        value={item.subject}
        error={errorOf('subject')}
        onChange={(event) => {
          onChange({ ...item, subject: event.target.value })
        }}
      />
      <EmojiField
        name="emoji"
        label={t('emoji')}
        value={item.emoji}
        onChange={(emoji) => {
          onChange({ ...item, emoji })
        }}
      />
      <TextField
        name="position"
        inputMode="numeric"
        label={t('position')}
        hint={t('positionHint')}
        value={item.position}
        error={errorOf('position')}
        onChange={(event) => {
          onChange({ ...item, position: event.target.value })
        }}
      />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t('weekdays')}</legend>
        <p className="text-sm text-muted-foreground">{t('weekdaysHint')}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {Object.values(WEEKDAY).map((day, index) => (
            <CheckField
              key={day}
              label={dayName.format(MONDAY + index * DAY_MS)}
              checked={item.weekdays.includes(day)}
              onChange={(on) => {
                onChange({ ...item, weekdays: toggled(item.weekdays, day, on) })
              }}
            />
          ))}
        </div>
      </fieldset>
      {item.fields.map((field, index) => {
        const line = lineOfField(field)
        const number = index + 1
        return (
          <ItemLine
            key={field.key}
            label={t('fieldLine', {
              number,
              name: field.name.trim() || t('fieldUnnamed'),
              type: t(`fieldType.${field.type}`).toLocaleLowerCase(locale)
            })}
            editLabel={t('editField', { number })}
            removeLabel={t('removeField', { number })}
            removeAsk={t('removeFieldAsk', { number })}
            invalid={invalid.has(line)}
            open={opened === line}
            onToggle={() => {
              onOpen(opened === line ? undefined : line)
            }}
            onRemove={() => {
              onChange({ ...item, fields: item.fields.filter((one) => one.key !== field.key) })
            }}
          >
            <FieldFields
              field={field}
              item={item}
              errorOf={errorsOf(`${item.key}.fields.${String(index)}`)}
              onChange={(changed) => {
                onChange({ ...item, fields: item.fields.map((one) => (one.key === changed.key ? changed : one)) })
              }}
            />
          </ItemLine>
        )
      })}
      {errorOf('fields') && (
        <p role="alert" className="text-sm text-destructive">
          {errorOf('fields')}
        </p>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="justify-self-start"
        onClick={() => {
          const field = newField()
          onChange({ ...item, fields: [...item.fields, field] })
          onOpen(lineOfField(field))
        }}
      >
        {t('addField')}
      </Button>
      {item.kind === FIXED_ITEM_KIND.Api ? <ApiFields {...props} /> : <SearchFields {...props} />}
    </>
  )
}
