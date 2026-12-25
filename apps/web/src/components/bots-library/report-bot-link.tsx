import { FlagIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'

/** The page that names the service's contact where no email is set: the terms of use, whose top says who answers. */
const TERMS_PATH = '/terms'

/**
 * The way to report a public bot (task 25.9): a link on its page to the contact of the service, the email that the legal pages name (an email that
 * opens with the bot's id in its subject, so that the owner knows which bot). Where the deployment names no contact the link leads to the terms of
 * use, which say how to write; the page never asks the visitor to sign in to report.
 */
export function ReportBotLink({ botId, contactEmail }: { botId: string; contactEmail: string | null }): JSX.Element {
  const t = useTranslations('PublicBot.report')
  const className = 'inline-flex w-fit items-center gap-2 text-sm underline underline-offset-4'
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground" data-testid="public-bot-report">
      <span>{t('lead')}</span>
      {contactEmail === null ? (
        <Link href={TERMS_PATH} className={className}>
          <FlagIcon aria-hidden="true" className="size-4" />
          {t('link')}
        </Link>
      ) : (
        <a
          href={`mailto:${contactEmail}?subject=${encodeURIComponent(t('subject', { id: botId }))}`}
          className={className}
        >
          <FlagIcon aria-hidden="true" className="size-4" />
          {t('link')}
        </a>
      )}
    </p>
  )
}
