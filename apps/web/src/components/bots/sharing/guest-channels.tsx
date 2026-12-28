import { type Bot, DESTINATION_MODE, NETWORK } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/**
 * The channels of a bot that is another user's, as a guest sees them: where it posts and in what mode, whether a token is set, and no form, with the reason:
 * where a bot posts, and the token it posts with, are its owner's (task 22.4).
 */
export function GuestChannels({ bot }: { bot: Bot }): JSX.Element {
  const t = useTranslations('Sharing.guest')
  const channels = bot.configuration.destinations
  return (
    <SettingsCard title={t('channelsTitle')} lead={t('channelsOwnerOnly')}>
      {channels.length === 0 ? (
        <p className="text-sm">{t('channelsNone')}</p>
      ) : (
        <ul className="grid gap-3" data-testid="guest-channels">
          {channels.map((destination) => (
            <li key={destination.id} className="grid min-w-0 gap-1 rounded-md border p-3 text-sm">
              <p className="font-medium break-all" data-selectable>
                {destination.network === NETWORK.Digest ? t('digest') : destination.channel}
              </p>
              <p className="text-muted-foreground">
                {t(
                  destination.mode === DESTINATION_MODE.Live
                    ? 'modeLive'
                    : destination.mode === DESTINATION_MODE.Test
                      ? 'modeTest'
                      : 'modeOff'
                )}
                {destination.network === NETWORK.Digest
                  ? ''
                  : ` · ${bot.tokens.some(({ destinationId }) => destinationId === destination.id) ? t('tokenSet') : t('tokenNone')}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
