import Image from 'next/image'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/**
 * The logo and the name of the service. With `compactOnPhone` the name is for a screen reader alone below the width of a small tablet, so that the
 * website's header, which has a menu button and the way in beside it, stays one row on a 360-pixel phone (I-226).
 */
export function Brand({ compactOnPhone = false }: { compactOnPhone?: boolean }): JSX.Element {
  const t = useTranslations('Common')
  return (
    <span className="inline-flex items-center gap-2 font-semibold">
      {/* A small copy of the logo, served as it is; the name beside it says what it is */}
      <Image src="/logo.png" alt="" width={28} height={28} unoptimized />
      {compactOnPhone ? <span className="max-sm:sr-only">{t('appName')}</span> : t('appName')}
    </span>
  )
}
