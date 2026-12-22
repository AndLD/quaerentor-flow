import type { Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** A refusal of a new bot by the plan, with the limit named. */
export function LimitNotice({ limit }: { limit: Limit }): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <p role="alert" className="text-sm text-destructive">
      {t('limit', { limit })}
    </p>
  )
}
