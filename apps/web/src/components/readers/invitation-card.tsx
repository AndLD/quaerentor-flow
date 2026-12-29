import Image from 'next/image'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { QrCode } from '@/components/security/qr-code'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SITE_PATH } from '@/lib/site/pages'
import { InvitationOpener } from './invitation-opener'

/** The look of the page: for a person who finds a phone hard to use, so the words and the button are large and nothing else asks for a press. */
const LINE = 'text-2xl leading-snug font-semibold text-balance [overflow-wrap:anywhere]'

/** The page of a link that works: the logo, one line of what will come, one large button, the small link to the policy and, on a computer, the QR code. */
export function InvitationCard({
  locale,
  telegramUrl,
  botName
}: {
  locale: string
  telegramUrl: string
  botName: string | undefined
}): JSX.Element {
  const t = useTranslations('Invite')
  const common = useTranslations('Common')
  const legal = useTranslations('Legal.links')
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-8 px-5 py-10 text-center">
      <Image src="/logo.png" alt={common('appName')} width={96} height={96} unoptimized preload />
      <h1 className={LINE}>{botName === undefined ? t('service') : t('bot', { name: botName })}</h1>
      <a
        href={telegramUrl}
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className={cn(
          buttonVariants({ size: 'default' }),
          'h-auto min-h-16 w-full rounded-2xl px-6 py-4 text-2xl font-semibold whitespace-normal'
        )}
      >
        {t('open')}
      </a>
      {/* A computer has no Telegram in its pocket: the phone reads the code from the screen. A phone shows no code, which it could not scan itself */}
      <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:block">
        <QrCode text={telegramUrl} label={t('qr')} />
      </div>
      {/* A plain link, so that the policy is a page of its own and carries nothing of this one with it */}
      <a
        href={`/${locale}${SITE_PATH.Privacy}`}
        referrerPolicy="no-referrer"
        className="tap-line text-sm text-muted-foreground underline underline-offset-4"
      >
        {legal('privacy')}
      </a>
      <InvitationOpener telegramUrl={telegramUrl} />
    </main>
  )
}

/** The page of a link that opens nothing: one line, the same for a cancelled link and for one that never was, and for a code that is none. */
export function EndedInvitationCard({ busy }: { busy: boolean }): JSX.Element {
  const t = useTranslations('Invite')
  const common = useTranslations('Common')
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-8 px-5 py-10 text-center">
      <Image src="/logo.png" alt={common('appName')} width={96} height={96} unoptimized preload />
      <h1 className={LINE}>{busy ? t('busy') : t('gone')}</h1>
    </main>
  )
}
