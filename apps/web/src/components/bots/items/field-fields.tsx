import { FIELD_TYPE, type FieldType, FIXED_ITEM_KIND } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { CheckField } from '@/components/account/check-field'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { FIELD_SOURCE, type FieldDraft, type FieldSource, type ItemDraft } from '@/lib/bots/items-draft'
import type { PartError } from './use-item-errors'

/** One value of an item: its name in the text, where it is read from, its type and its checks. */
export function FieldFields({
  field,
  number,
  item,
  errorOf,
  onChange,
  onRemove
}: {
  field: FieldDraft
  number: number
  item: ItemDraft
  errorOf: PartError
  onChange: (field: FieldDraft) => void
  onRemove: () => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const change = (part: Partial<FieldDraft>): void => {
    onChange({ ...field, ...part })
  }
  const input = (
    name: 'name' | 'min' | 'max' | 'decimals' | 'maxLength' | 'format' | 'description',
    hint?: string
  ): JSX.Element => (
    <TextField
      name={name}
      label={t(name === 'name' ? 'fieldName' : name === 'description' ? 'fieldDescription' : name)}
      hint={hint}
      value={field[name]}
      error={errorOf(name)}
      onChange={(event) => {
        change({ [name]: event.target.value })
      }}
    />
  )
  return (
    <fieldset className="grid min-w-0 gap-4 border-l-2 pl-4">
      <legend className="mb-2 text-sm font-medium">{t('field', { number })}</legend>
      {input('name', t('fieldNameHint'))}
      <SelectField
        name="type"
        label={t('type')}
        value={field.type}
        onChange={(event) => {
          change({ type: event.target.value as FieldType })
        }}
      >
        {Object.values(FIELD_TYPE).map((type) => (
          <option key={type} value={type}>
            {t(`fieldType.${type}`)}
          </option>
        ))}
      </SelectField>
      {item.kind === FIXED_ITEM_KIND.Search ? (
        input('description')
      ) : (
        <>
          <SelectField
            name="source"
            label={t('source')}
            value={field.source}
            onChange={(event) => {
              change({ source: event.target.value as FieldSource })
            }}
          >
            <option value={FIELD_SOURCE.Path}>{t('sourcePath')}</option>
            <option value={FIELD_SOURCE.Selector}>{t('sourceSelector')}</option>
          </SelectField>
          <TextField
            name="place"
            label={t(field.source === FIELD_SOURCE.Path ? 'sourcePath' : 'sourceSelector')}
            hint={t(field.source === FIELD_SOURCE.Path ? 'pathHint' : 'selectorHint')}
            value={field.place}
            error={errorOf(field.source)}
            onChange={(event) => {
              change({ place: event.target.value })
            }}
          />
          {item.requests.length > 1 && (
            <SelectField
              name="request"
              label={t('fieldRequest')}
              value={field.request}
              error={errorOf('request')}
              onChange={(event) => {
                change({ request: event.target.value })
              }}
            >
              <option value="">{t('chooseRequest')}</option>
              {item.requests.map((request, index) => (
                <option key={request.id} value={request.id}>
                  {t('request', { number: index + 1 })}
                </option>
              ))}
            </SelectField>
          )}
        </>
      )}
      {field.type === FIELD_TYPE.Number && (
        <>
          {input('min')}
          {input('max')}
          {input('decimals')}
          <CheckField
            label={t('decimalComma')}
            checked={field.decimalComma}
            onChange={(decimalComma) => {
              change({ decimalComma })
            }}
          />
        </>
      )}
      {field.type === FIELD_TYPE.Text && input('maxLength')}
      {field.type === FIELD_TYPE.Date && input('format', t('formatHint'))}
      <CheckField
        label={t('highlight')}
        checked={field.highlight}
        onChange={(highlight) => {
          change({ highlight })
        }}
      />
      <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={onRemove}>
        {t('removeField', { number })}
      </Button>
    </fieldset>
  )
}
