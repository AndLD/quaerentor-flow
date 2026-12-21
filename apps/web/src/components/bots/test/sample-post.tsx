import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import type { TOPIC_EXAMPLES } from '@/lib/guide/steps'

/** A made-up post of an example topic, shown where no test run can be made; it says that it is a sample and no real news. */
export function SamplePost({ example }: { example: (typeof TOPIC_EXAMPLES)[number] }): JSX.Element {
  const t = useTranslations('Test.sample')
  return (
    <figure className="grid gap-2">
      <figcaption className="text-sm text-muted-foreground">{t('note')}</figcaption>
      <div className="grid gap-2 rounded-lg border bg-background p-3">
        <p className="font-semibold">{t(`${example}.header`)}</p>
        <ul className="grid gap-1">
          <li>▪️ {t(`${example}.first`)}</li>
          <li>▪️ {t(`${example}.second`)}</li>
          <li>▪️ {t(`${example}.third`)}</li>
        </ul>
      </div>
    </figure>
  )
}
