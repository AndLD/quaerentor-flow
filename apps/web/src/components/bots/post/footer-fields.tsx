import { PROMPT_PLACEHOLDERS, TEMPLATE_PLACEHOLDER } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { type FooterLineDraft, isGenerated, newFooterLine } from '@/lib/bots/post-draft'
import { LineFields } from './line-fields'
import { type PostErrorOf, writtenOf } from './use-post-text'

/** What the language model is asked for the place it fills in a footer's line. */
function PromptFields({
  line,
  errorOf,
  cautionOf,
  onChange
}: {
  line: FooterLineDraft
  errorOf: (field: string) => string | undefined
  cautionOf: (text: string) => string | undefined
  onChange: (line: FooterLineDraft) => void
}): JSX.Element {
  const t = useTranslations('Bots.post')
  return (
    <>
      <TextAreaField
        name="prompt"
        label={t('prompt')}
        hint={t('promptHint', { names: writtenOf(PROMPT_PLACEHOLDERS) })}
        value={line.prompt}
        error={errorOf('prompt')}
        onChange={(event) => {
          onChange({ ...line, prompt: event.target.value })
        }}
      />
      <TextField
        name="fallback"
        label={t('fallback')}
        hint={t('fallbackHint')}
        value={line.fallback}
        error={errorOf('fallback')}
        caution={cautionOf(line.fallback)}
        onChange={(event) => {
          onChange({ ...line, fallback: event.target.value })
        }}
      />
      <TextField
        name="maxLength"
        label={t('maxLength')}
        hint={t('maxLengthHint')}
        inputMode="numeric"
        value={line.maxLength}
        error={errorOf('maxLength')}
        onChange={(event) => {
          onChange({ ...line, maxLength: event.target.value })
        }}
      />
    </>
  )
}

/** The lines at the end of a post. */
export function FooterFields({
  lines,
  fieldOf,
  errorOf,
  cautionOf,
  onChange
}: {
  lines: readonly FooterLineDraft[]
  fieldOf: (line: string, field: string) => string
  errorOf: PostErrorOf
  cautionOf: (text: string) => string | undefined
  onChange: (lines: readonly FooterLineDraft[]) => void
}): JSX.Element {
  const t = useTranslations('Bots.post')
  const change = (changed: FooterLineDraft): void => {
    onChange(lines.map((line) => (line.key === changed.key ? changed : line)))
  }
  return (
    <>
      {lines.map((line, index) => (
        <LineFields
          key={line.key}
          title={t('footerLine', { number: index + 1 })}
          kind="footer"
          line={line}
          error={errorOf(fieldOf(line.key, 'text'))}
          caution={cautionOf(line.text)}
          onChange={change}
        >
          {isGenerated(line) && (
            <PromptFields
              line={line}
              errorOf={(field) => errorOf(fieldOf(line.key, field))}
              cautionOf={cautionOf}
              onChange={change}
            />
          )}
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className="justify-self-start"
            onClick={() => {
              onChange(lines.filter(({ key }) => key !== line.key))
            }}
          >
            {t('removeFooterLine', { number: index + 1 })}
          </Button>
        </LineFields>
      ))}
      <div className="grid justify-items-start gap-2">
        <Button
          variant="outline"
          type="button"
          onClick={() => {
            onChange([...lines, newFooterLine()])
          }}
        >
          {t('addFooterLine')}
        </Button>
        <p className="text-sm text-muted-foreground">
          {t('generatedHint', { name: writtenOf([TEMPLATE_PLACEHOLDER.Generated]) })}
        </p>
      </div>
    </>
  )
}
