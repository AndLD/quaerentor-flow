import Image from 'next/image'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** The logo and the name of the service. */
export function Brand(): JSX.Element {
  const t = useTranslations('Common')
  return (
    <span className="inline-flex items-center gap-2 font-semibold">
      {/* A small copy of the logo, served as it is; the name beside it says what it is */}
      <Image src="/logo.png" alt="" width={28} height={28} unoptimized />
      {t('appName')}
    </span>
  )
}
