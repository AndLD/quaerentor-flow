import { useTranslations } from 'next-intl'
import type { ComponentProps, JSX } from 'react'

/**
 * The "Support us" link to the donation service (task 14.8, Q23). It opens the service's page in a new tab; with no address (the setting is
 * empty) it renders nothing, so that the link is nowhere on the site until the owner sets it.
 */
export function SupportLink({
  url,
  ...props
}: { url: string | null } & Omit<ComponentProps<'a'>, 'href' | 'target' | 'rel'>): JSX.Element | null {
  const t = useTranslations('Support')
  if (url === null) return null
  return (
    <a {...props} href={url} target="_blank" rel="noopener noreferrer">
      {t('link')}
    </a>
  )
}
