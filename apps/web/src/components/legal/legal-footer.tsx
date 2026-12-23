import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { CookieSettingsButton } from '@/components/consent/cookie-settings-button'
import { SupportLink } from '@/components/support/support-link'
import { Link } from '@/i18n/navigation'
import { SITE_PATH } from '@/lib/site/pages'

/**
 * The footer of every page of the website (task 14.5): the name of the service and the links to the terms of use and the privacy policy,
 * with the "Support us" link while its address is set (task 14.8).
 */
export function LegalFooter({ supportUrl }: { supportUrl: string | null }): JSX.Element {
  const site = useTranslations('Site')
  const t = useTranslations('Legal.links')
  return (
    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-4 text-sm text-muted-foreground">
      <span>{site('footer')}</span>
      <nav aria-label={t('label')} className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href={SITE_PATH.Terms} className="tap-line underline underline-offset-4">
          {t('terms')}
        </Link>
        <Link href={SITE_PATH.Privacy} className="tap-line underline underline-offset-4">
          {t('privacy')}
        </Link>
        <Link href={SITE_PATH.Cookies} className="tap-line underline underline-offset-4">
          {t('cookies')}
        </Link>
        <SupportLink url={supportUrl} className="tap-line underline underline-offset-4" />
        <CookieSettingsButton className="tap-line underline underline-offset-4" />
      </nav>
    </footer>
  )
}
