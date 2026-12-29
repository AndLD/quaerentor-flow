'use client'

import { type IdeaAllowance, SETUP_STEP, TEST_RESIDENCE, type TestMode, type Limit } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { IdeaCard } from '@/components/bots/idea/idea-card'
import { NewBotForm } from '@/components/bots/new-bot-form'
import { canTestAgain } from '@/components/bots/test/quick-change-form'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { startTestRun } from '@/lib/bots/start-test'
import { TOPIC_EXAMPLES } from '@/lib/guide/steps'
import { WELCOME_PATH } from '@/lib/session/areas'
import { markSetup } from '@/lib/setup/mark'

interface FirstBotStepProps {
  language: string
  timeZone: string
  botLimit: Limit
  /** How many bots the user has now. */
  botsUsed: number
  /** What the user has left of the suggestions from a sentence (I-237). */
  allowance: IdeaAllowance
  /** The most characters of the sentence that the bot is made from, by the user's plan. */
  sentenceLimit: number
  mode: TestMode
  ownKey: boolean
}

/**
 * The bot of the first setup (task 21.5): a sentence that the model makes a bot of (21.9), or an example. Where a test run can be made now,
 * the press that makes an example's bot runs it; otherwise the setup offers the run, which says why it cannot.
 */
export function FirstBotStep({
  language,
  timeZone,
  botLimit,
  botsUsed,
  allowance,
  sentenceLimit,
  mode,
  ownKey
}: FirstBotStepProps): JSX.Element {
  const t = useTranslations('Guide.examples')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const stay = (botId: string): void => {
    router.push(`${WELCOME_PATH}?bot=${botId}`)
    router.refresh()
  }
  const example = async (botId: string): Promise<void> => {
    markSetup(SETUP_STEP.SettingsAccepted)
    if (mode.residence === TEST_RESIDENCE.Outside && canTestAgain(mode)) {
      const { data } = await startTestRun(api, botId)
      if (data !== undefined) {
        router.push(`/app/bots/${botId}/runs/${data.id}`)
        return
      }
    }
    stay(botId)
  }
  return (
    <>
      <IdeaCard
        mode={mode}
        ownKey={ownKey}
        botLimit={botLimit}
        botsUsed={botsUsed}
        allowance={allowance}
        sentenceLimit={sentenceLimit}
        timeZone={timeZone}
        offersTest
        onCreated={stay}
      />
      <NewBotForm
        language={language}
        timeZone={timeZone}
        botLimit={botLimit}
        examples={TOPIC_EXAMPLES.map((id) => ({
          id,
          label: t(`${id}.label`),
          name: t(`${id}.name`),
          topic: t(`${id}.topic`)
        }))}
        examplesLabel={t('title')}
        onCreated={(botId) => void example(botId)}
      />
    </>
  )
}
