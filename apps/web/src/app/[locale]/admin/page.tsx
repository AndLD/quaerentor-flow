import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Notice } from '@/components/shell/notice'

export default function AdminPage(): JSX.Element {
  const t = useTranslations('Admin')
  return <Notice title={t('title')} text={t('empty')} />
}
