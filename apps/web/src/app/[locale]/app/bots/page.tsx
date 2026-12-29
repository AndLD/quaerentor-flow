import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotList } from '@/components/bots/bot-list'
import { EndedNotice } from '@/components/bots/sharing/ended-notice'
import { SharedWithMe } from '@/components/bots/sharing/shared-with-me'
import { IdeaCard } from '@/components/bots/idea/idea-card'
import { NewBotForm } from '@/components/bots/new-bot-form'
import { readBots } from '@/lib/bots/read-bots'
import { readMyInvitations, readSharing } from '@/lib/bots/read-standing'
import { hasOwnGeminiKey, readIdeaAllowance, readTestMode } from '@/lib/bots/read-test'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`. */
function BotsTitle(): JSX.Element {
  const t = useTranslations('Bots')
  return <h1 className="text-2xl font-semibold">{t('title')}</h1>
}

export default async function BotsPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  /** `ended` and `left` bring a guest here from a bot they no longer have (task 22.4). */
  searchParams?: Promise<{ ended?: string; left?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const brought = await searchParams
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [bots, usage, mode, ownKey, sharing, invitations, allowance] = await Promise.all([
    readBots(),
    readLimits(),
    readTestMode(),
    hasOwnGeminiKey(),
    readSharing(),
    readMyInvitations(),
    readIdeaAllowance()
  ])
  const timeZone = timeZoneName(account.timeZone)
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <BotsTitle />
      {brought?.ended !== undefined && <EndedNotice reason="ended" />}
      {brought?.left !== undefined && <EndedNotice reason="left" />}
      <SharedWithMe invitations={invitations} bots={sharing.shared} timeZone={timeZone} />
      <BotList
        bots={bots}
        used={usage.botsUsed}
        limit={usage.limits.bots}
        timeZone={timeZone}
        guestCounts={sharing.guestCounts}
      />
      {ownKey && (
        <IdeaCard
          mode={mode}
          ownKey
          botLimit={usage.limits.bots}
          botsUsed={usage.botsUsed}
          allowance={allowance}
          sentenceLimit={usage.limits.sentenceLength}
          timeZone={account.timeZone}
        />
      )}
      <NewBotForm language={account.language} timeZone={account.timeZone} botLimit={usage.limits.bots} />
    </div>
  )
}
