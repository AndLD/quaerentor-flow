'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useEffect } from 'react'
import { Notice } from '@/components/shell/notice'
import { Button } from '@/components/ui/button'
import { reportFromBrowser } from '@/lib/errors/browser-reporter'

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }): JSX.Element {
  const t = useTranslations('Error')
  useEffect(() => {
    reportFromBrowser(error)
  }, [error])
  return (
    <Notice title={t('title')} text={t('text')}>
      <Button onClick={reset}>{t('retry')}</Button>
    </Notice>
  )
}
