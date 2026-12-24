import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'

/** The field of blocked sites in the making of a bot, closed at first (I-94): a domain or a whole ending, one per line. */
export function BlockedSitesDetails({
  value,
  error,
  onChange
}: {
  value: string
  error: string | undefined
  onChange: (value: string) => void
}): JSX.Element {
  const t = useTranslations('Bots.criteria')
  return (
    <details className="grid gap-2" open={error !== undefined || undefined}>
      <summary className="tap-line cursor-pointer text-sm font-medium">{t('blockedOptional')}</summary>
      <TextAreaField
        name="blocked"
        label={t('blocked')}
        hint={t('blockedHint')}
        value={value}
        error={error}
        onChange={(event) => {
          onChange(event.target.value)
        }}
      />
    </details>
  )
}
