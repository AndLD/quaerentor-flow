import type { AccountSecurity } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Notice } from '@/components/shell/notice'
import { Link } from '@/i18n/navigation'
import { SECURITY_PATH } from '@/lib/session/areas'

/**
 * What an admin whose session did not pass the second factor sees instead of the area (record 0005), with the reason and what opens it: no
 * password (an account of Google alone) and no authenticator app each point to the security settings; a person who has both signed in with
 * Google and signs in again with the password and the code.
 */
export function ClosedNotice({ ways }: { ways: Pick<AccountSecurity, 'password' | 'authenticator'> }): JSX.Element {
  const t = useTranslations('Admin.closed')
  const settings = !ways.password || !ways.authenticator
  const reason = !ways.password ? 'noPassword' : !ways.authenticator ? 'noAuthenticator' : 'withGoogle'
  return (
    <Notice title={t('title')} text={t(reason)}>
      {settings && (
        <Link href={SECURITY_PATH} className="font-medium text-primary underline underline-offset-4">
          {t('securityLink')}
        </Link>
      )}
    </Notice>
  )
}
