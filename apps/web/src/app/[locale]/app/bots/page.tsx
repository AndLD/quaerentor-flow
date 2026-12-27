import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotList } from '@/components/bots/bot-list'
import { IdeaCard } from '@/components/bots/idea/idea-card'
import { NewBotForm } from '@/components/bots/new-bot-form'
import { readBots } from '@/lib/bots/read-bots'
import { hasOwnGeminiKey, readTestMode } from '@/lib/bots/read-test'
import { readLimits } from '@/lib/limits/read-limits'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`. */
function BotsTitle(): JSX.Element {
  const t = useTranslations('Bots')
  return <h1 className="text-2xl font-semibold">{t('title')}</h1>
}

export default async function BotsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [bots, usage, mode, ownKey] = await Promise.all([readBots(), readLimits(), readTestMode(), hasOwnGeminiKey()])
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <BotsTitle />
      <BotList bots={bots} used={usage.botsUsed} limit={usage.limits.bots} timeZone={timeZoneName(account.timeZone)} />
      {ownKey && (
        <IdeaCard
          mode={mode}
          ownKey
          botLimit={usage.limits.bots}
          sentenceLimit={usage.limits.sentenceLength}
          timeZone={account.timeZone}
        />
      )}
      <NewBotForm language={account.language} timeZone={account.timeZone} botLimit={usage.limits.bots} />
    </div>
  )
}
