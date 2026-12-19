import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Notice } from '@/components/shell/notice'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

export default function NotFoundPage(): JSX.Element {
  const t = useTranslations('NotFound')
  const common = useTranslations('Common')
  return (
    <Notice title={t('title')} text={t('text')}>
      <Button asChild>
        <Link href="/">{common('home')}</Link>
      </Button>
    </Notice>
  )
}
