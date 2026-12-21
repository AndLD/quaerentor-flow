'use client'

import type { TestMode } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { IdeaCard } from '@/components/bots/idea/idea-card'
import { NewBotForm } from '@/components/bots/new-bot-form'
import { useRouter } from '@/i18n/navigation'
import { onboardingPath, TOPIC_EXAMPLES } from '@/lib/guide/steps'

interface FirstBotStepProps {
  language: string
  botLimit: number
  mode: TestMode
  ownKey: boolean
}

/**
 * The first bot of the onboarding: a sentence that the model makes a bot of (21.9), and the form of a new bot with topics to start from, which
 * goes on to the bot's channel.
 */
export function FirstBotStep({ language, botLimit, mode, ownKey }: FirstBotStepProps): JSX.Element {
  const t = useTranslations('Guide.examples')
  const router = useRouter()
  const next = (botId: string): void => {
    router.push(onboardingPath('channel', botId))
  }
  return (
    <>
      <IdeaCard mode={mode} ownKey={ownKey} botLimit={botLimit} offersTest onCreated={next} />
      <NewBotForm
        language={language}
        botLimit={botLimit}
        examples={TOPIC_EXAMPLES.map((id) => ({
          id,
          label: t(`${id}.label`),
          name: t(`${id}.name`),
          topic: t(`${id}.topic`)
        }))}
        examplesLabel={t('title')}
        onCreated={next}
      />
    </>
  )
}
