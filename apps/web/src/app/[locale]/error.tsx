'use client'

import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Notice } from '@/components/shell/notice'
import { Button } from '@/components/ui/button'

export default function ErrorPage({ reset }: { reset: () => void }): JSX.Element {
  const t = useTranslations('Error')
  return (
    <Notice title={t('title')} text={t('text')}>
      <Button onClick={reset}>{t('retry')}</Button>
    </Notice>
  )
}
