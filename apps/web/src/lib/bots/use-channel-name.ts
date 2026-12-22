'use client'

import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'

/** What a destination's channel is called on a page: the digest's marker is the user's private chat, any other is its address. */
export function useChannelName(): (channel: string) => string {
  const t = useTranslations('Bots.channels.digest')
  return (channel) => (channel === DIGEST_CHANNEL ? t('name') : channel)
}
