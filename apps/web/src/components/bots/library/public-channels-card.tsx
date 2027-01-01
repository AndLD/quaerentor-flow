'use client'

import {
  type BotProfile,
  MAX_PUBLIC_CHANNEL_NAME_LENGTH,
  PRESS_DAYS,
  type PublicChannelInput,
  TELEGRAM_INVITE_LINK
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'

type Offer = BotProfile['channels'][number]

/** What the owner has typed for a channel: whether it is switched on, the name the page shows and, for a private channel, the invitation link. */
interface Entry {
  readonly on: boolean
  readonly name: string
  readonly link: string
}

const entryOf = ({ on, name, link }: Offer): Entry => ({ on, name, link: link ?? '' })

/** The channels of the set that are on, as the profile takes them: a channel with a public name takes no link. */
const inputsOf = (offers: readonly Offer[], entries: Readonly<Record<string, Entry>>): PublicChannelInput[] =>
  offers.flatMap((offer) => {
    const entry = entries[offer.destinationId]
    if (entry === undefined || !entry.on) return []
    return [
      {
        destinationId: offer.destinationId,
        ...(entry.name.trim() !== '' && { name: entry.name.trim() }),
        ...(!offer.named && { link: entry.link.trim() })
      }
    ]
  })

/**
 * The Telegram channels of a bot that its page in the bots library offers to join (I-243): a switch for each live channel, off at first. A private channel
 * is joined by the invitation link of Telegram that its owner gives, and is shown by the name that they give. What a switch changes reaches the public with
 * the next update, as the description does, and a channel switched off is hidden at once.
 */
export function PublicChannelsCard({
  profile,
  pending,
  onSave
}: {
  profile: BotProfile
  pending: boolean
  onSave: (channels: PublicChannelInput[]) => Promise<void>
}): JSX.Element {
  const t = useTranslations('Bots.library.channels')
  const offers = profile.channels
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(offers.map((offer) => [offer.destinationId, entryOf(offer)]))
  )
  const [tried, setTried] = useState(false)

  const entryFor = (offer: Offer): Entry => entries[offer.destinationId] ?? entryOf(offer)
  const change = (offer: Offer, next: Partial<Entry>): void => {
    setEntries((now) => ({ ...now, [offer.destinationId]: { ...entryFor(offer), ...next } }))
  }
  /** What is wrong with a channel that is switched on, in the words of the page; none when it holds. */
  const problemOf = (offer: Offer): 'name' | 'link' | null => {
    const entry = entryFor(offer)
    if (!entry.on || offer.named) return null
    if (!TELEGRAM_INVITE_LINK.test(entry.link.trim())) return 'link'
    return entry.name.trim() === '' ? 'name' : null
  }
  const changed = offers.some((offer) => {
    const entry = entryFor(offer)
    const was = entryOf(offer)
    return entry.on !== was.on || (entry.on && (entry.name.trim() !== was.name || entry.link.trim() !== was.link))
  })
  const refused = offers.some((offer) => problemOf(offer) !== null)

  return (
    <SettingsCard id="public-channels" title={t('title')} lead={t('lead')}>
      <div data-testid="public-channels" className="grid gap-4">
        {offers.length === 0 && (
          <p className="text-sm text-muted-foreground" data-testid="no-channels">
            {t('none')}
          </p>
        )}
        {offers.map((offer) => {
          const entry = entryFor(offer)
          const problem = tried ? problemOf(offer) : null
          return (
            <fieldset
              key={offer.destinationId}
              className="grid gap-2 rounded-md border p-3"
              data-testid={`public-channel-${offer.destinationId}`}
              disabled={pending}
            >
              <legend className="px-1 text-sm font-medium">{offer.address}</legend>
              <CheckField
                label={t('show')}
                checked={entry.on}
                disabled={pending}
                onChange={(on) => {
                  change(offer, { on })
                }}
              />
              {entry.on && (
                <>
                  <p className="text-sm text-muted-foreground">{t('everyoneSees')}</p>
                  <TextField
                    name={`channel-name-${offer.destinationId}`}
                    label={t('name')}
                    hint={offer.named ? t('nameHintNamed', { address: offer.address }) : t('nameHintPrivate')}
                    value={entry.name}
                    maxLength={MAX_PUBLIC_CHANNEL_NAME_LENGTH}
                    {...(problem === 'name' && { error: t('nameNeeded') })}
                    onChange={(event) => {
                      change(offer, { name: event.target.value })
                    }}
                  />
                  {!offer.named && (
                    <>
                      <TextField
                        name={`channel-link-${offer.destinationId}`}
                        label={t('link')}
                        hint={t('linkHint')}
                        placeholder="https://t.me/+…"
                        inputMode="url"
                        autoComplete="off"
                        value={entry.link}
                        {...(problem === 'link' && { error: t('linkRefused') })}
                        onChange={(event) => {
                          change(offer, { link: event.target.value })
                        }}
                      />
                      <p className="text-sm text-muted-foreground">{t('anyoneMayJoin')}</p>
                    </>
                  )}
                </>
              )}
              {offer.on && (
                <p className="text-sm" data-testid={`public-channel-presses-${offer.destinationId}`}>
                  {t('presses', { total: offer.presses.total, recent: offer.presses.recent, days: PRESS_DAYS })}
                </p>
              )}
            </fieldset>
          )
        })}
        {offers.length > 0 && (
          <>
            {profile.anonymous && (
              <p className="text-sm text-muted-foreground" data-testid="channels-anonymous">
                {t('anonymousWarning')}
              </p>
            )}
            <p className="text-sm text-muted-foreground">{t('pressesNote')}</p>
            <Button
              type="button"
              disabled={pending || !changed}
              onClick={() => {
                setTried(true)
                if (!refused) void onSave(inputsOf(offers, entries))
              }}
            >
              {t('save')}
            </Button>
          </>
        )}
      </div>
    </SettingsCard>
  )
}
