import { ALLOWED_PLACEHOLDERS, TEXT_STYLE, type TextStyle } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { CheckField } from '@/components/account/check-field'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import type { LineDraft, TemplateLineName } from '@/lib/bots/post-draft'
import { writtenOf } from './use-post-text'

/** The lines that a template may leave out. */
const OPTIONAL_LINES: readonly string[] = ['subheader', 'summary', 'topicNote'] satisfies TemplateLineName[]

/** One line of a template: its text, how it is formatted, and what its kind adds. */
export function LineFields<Line extends LineDraft>({
  title,
  kind,
  line,
  error,
  caution,
  onChange,
  children
}: {
  title: string
  kind: keyof typeof ALLOWED_PLACEHOLDERS
  line: Line
  error: string | undefined
  caution: string | undefined
  onChange: (line: Line) => void
  children?: ReactNode
}): JSX.Element {
  const t = useTranslations('Bots.post')
  const allowed = ALLOWED_PLACEHOLDERS[kind]
  const hints = [
    ...(allowed.length > 0 ? [t('placeholders', { names: writtenOf(allowed) })] : []),
    ...(OPTIONAL_LINES.includes(kind) ? [t('optional')] : [])
  ]
  return (
    <fieldset className="grid min-w-0 gap-4 rounded-md border p-4">
      <legend className="px-1 font-medium">{title}</legend>
      <TextField
        name="text"
        label={t('text')}
        hint={hints.join(' ')}
        value={line.text}
        error={error}
        caution={caution}
        onChange={(event) => {
          onChange({ ...line, text: event.target.value })
        }}
      />
      <SelectField
        name="style"
        label={t('style')}
        value={line.style}
        onChange={(event) => {
          onChange({ ...line, style: event.target.value as TextStyle })
        }}
      >
        {Object.values(TEXT_STYLE).map((style) => (
          <option key={style} value={style}>
            {t(`styles.${style}`)}
          </option>
        ))}
      </SelectField>
      <CheckField
        label={t('upperCase')}
        checked={line.upperCase}
        onChange={(upperCase) => {
          onChange({ ...line, upperCase })
        }}
      />
      {children}
    </fieldset>
  )
}
