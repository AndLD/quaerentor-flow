import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'

/**
 * What a person does whose sign-up was refused as a taken email: it may be their own sign-up that still waits for its code, and then the
 * password that counts is the first one, never the one just typed (I-183). It says the same to everyone, so it tells a stranger nothing of
 * the email that the refusal did not tell.
 */
export function EmailTakenHelp(): JSX.Element {
  const t = useTranslations('SignUp')
  return (
    <div data-selectable className="grid gap-2 text-sm text-muted-foreground">
      <p>{t('takenHelp')}</p>
      <p className="flex flex-wrap gap-x-4">
        <Link href="/confirm-email" className="tap-line underline">
          {t('takenConfirm')}
        </Link>
        <Link href="/reset-password" className="tap-line underline">
          {t('takenReset')}
        </Link>
      </p>
    </div>
  )
}
