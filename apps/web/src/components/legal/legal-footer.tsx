import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { SITE_PATH } from '@/lib/site/pages'

/** The footer of every page of the website (task 14.5): the name of the service and the links to the terms of use and the privacy policy. */
export function LegalFooter(): JSX.Element {
  const site = useTranslations('Site')
  const t = useTranslations('Legal.links')
  return (
    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-4 text-sm text-muted-foreground">
      <span>{site('footer')}</span>
      <nav aria-label={t('label')} className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href={SITE_PATH.Terms} className="underline underline-offset-4">
          {t('terms')}
        </Link>
        <Link href={SITE_PATH.Privacy} className="underline underline-offset-4">
          {t('privacy')}
        </Link>
      </nav>
    </footer>
  )
}
