import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Notice } from '@/components/shell/notice'

export default function LandingPage(): JSX.Element {
  const t = useTranslations('Site')
  return <Notice branded title={t('title')} text={t('lead')} />
}
