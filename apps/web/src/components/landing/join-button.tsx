import type { SignUpStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { SITE_PATH } from '@/lib/site/pages'

/**
 * The landing page's main button, by the switches of the sign-up: "Join the waiting list" with a line on what happens then while the list
 * is on, "Sign up" when accounts open by themselves, and no button while the sign-up is off.
 */
export function JoinButton({ status }: { status: SignUpStatus }): JSX.Element | null {
  const t = useTranslations('Landing.join')
  if (!status.open) return null
  const waiting = status.waitingList
  return (
    <div className="flex flex-col items-center gap-2">
      <Button asChild>
        <Link href={SITE_PATH.SignUp}>{waiting ? t('waiting') : t('open')}</Link>
      </Button>
      {waiting ? <p className="max-w-md text-sm text-muted-foreground">{t('waitingNote')}</p> : null}
    </div>
  )
}
