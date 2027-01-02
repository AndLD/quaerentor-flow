'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useEffect } from 'react'
import { Notice } from '@/components/shell/notice'
import { Button } from '@/components/ui/button'
import { reportFromBrowser } from '@/lib/errors/browser-reporter'

export default function ErrorPage({
  error,
  reset
}: {
  error: Error & { digest?: string }
  reset: () => void
}): JSX.Element {
  const t = useTranslations('Error')
  useEffect(() => {
    // An error of the server has a digest and was reported there, with its real message; only the errors of the page itself are reported here
    if (error.digest === undefined) reportFromBrowser(error)
  }, [error])
  return (
    <Notice title={t('title')} text={t('text')}>
      <Button onClick={reset}>{t('retry')}</Button>
    </Notice>
  )
}
