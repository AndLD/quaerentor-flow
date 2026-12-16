'use client'

import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { NewBotForm } from '@/components/bots/new-bot-form'
import { useRouter } from '@/i18n/navigation'
import { onboardingPath, TOPIC_EXAMPLES } from '@/lib/guide/steps'

/** The first bot of the onboarding: the form of a new bot with topics to start from, which goes on to the bot's channel. */
export function FirstBotStep({ language, botLimit }: { language: string; botLimit: number }): JSX.Element {
  const t = useTranslations('Guide.examples')
  const router = useRouter()
  return (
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
      onCreated={(botId) => {
        router.push(onboardingPath('channel', botId))
      }}
    />
  )
}
