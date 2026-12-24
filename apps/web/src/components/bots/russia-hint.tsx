import { type BotLanguage } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { editorPath } from '@/lib/bots/bot-editors'
import { offersLeaveOutRussia, useFromUkraine } from '@/lib/bots/leave-out-russia'

/**
 * The hint of a bot whose language is Russian, which leads to the option "Leave out media from Russia" on its page of sources (I-94): shown
 * under the same rule as the option in the making of a bot, while the option is off.
 */
export function RussiaHint({
  botId,
  language,
  leavesOut,
  timeZone
}: {
  botId: string
  language: BotLanguage
  leavesOut: boolean
  timeZone: string
}): JSX.Element | null {
  const t = useTranslations('Bots.russia')
  const fromUkraine = useFromUkraine(timeZone)
  if (leavesOut || !offersLeaveOutRussia(language, fromUkraine)) return null
  return (
    <p className="text-sm text-muted-foreground">
      {t('hint')}{' '}
      <Link href={editorPath(botId, 'sources')} className="font-medium underline-offset-4 hover:underline">
        {t('hintLink')}
      </Link>
    </p>
  )
}
