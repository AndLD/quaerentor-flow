'use client'

import type { AdminGuest, AdminSharedBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** The button that ends the access of one guest of one bot, as the owner would end it; the guest is told. */
function EndAccess({ botId, userId, label }: { botId: string; userId: string; label: string }): JSX.Element {
  const t = useTranslations('AdminGuests')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: NOTHING,
    send: () => api.DELETE('/admin/bots/{botId}/guests/{userId}', { params: { path: { botId, userId } } }),
    onSuccess: () => {
      router.refresh()
    }
  })
  return (
    <div className="grid gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={form.pending}
        aria-label={t('endFor', { who: label })}
        onClick={() => {
          void form.run({})
        }}
      >
        <PendingLabel pending={form.pending} label={t('end')} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={form.failure} />
    </div>
  )
}

/** Who a guest is to the admin: the name and the address, or one of them. */
const whoOf = ({ name, email }: { name: string | null; email: string | null }, fallback: string): string =>
  [name, email].filter((part) => part !== null && part !== '').join(' · ') || fallback

/** The guests of a bot, on its page in the admin area (task 22.5), with the access of each and the end of it. */
export function BotGuestsCard({
  botId,
  guests,
  canManage
}: {
  botId: string
  guests: readonly AdminGuest[]
  canManage: boolean
}): JSX.Element {
  const t = useTranslations('AdminGuests')
  return (
    <SettingsCard title={t('guestsTitle')} lead={t('guestsLead')}>
      {guests.length === 0 ? (
        <p className="text-sm">{t('noGuests')}</p>
      ) : (
        <ul className="grid gap-3">
          {guests.map((guest) => {
            const who = whoOf(guest, guest.userId)
            return (
              <li key={guest.userId} className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid gap-1 text-sm">
                  <Link
                    href={`/admin/users/${guest.userId}`}
                    data-selectable
                    className="break-words underline underline-offset-4"
                  >
                    {who}
                  </Link>
                  <span>
                    {t(`access.${guest.access}`)}
                    {guest.resting && ` · ${t('resting')}`}
                  </span>
                </div>
                {canManage && <EndAccess botId={botId} userId={guest.userId} label={who} />}
              </li>
            )
          })}
        </ul>
      )}
    </SettingsCard>
  )
}

/** The bots that other users shared with the user, on the user's page in the admin area (task 22.5). */
export function SharedBotsCard({
  userId,
  bots,
  canManage
}: {
  userId: string
  bots: readonly AdminSharedBot[]
  canManage: boolean
}): JSX.Element {
  const t = useTranslations('AdminGuests')
  return (
    <SettingsCard title={t('sharedTitle')} lead={t('sharedLead')}>
      {bots.length === 0 ? (
        <p className="text-sm">{t('noShared')}</p>
      ) : (
        <ul className="grid gap-3">
          {bots.map((bot) => (
            <li key={bot.botId} className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid gap-1 text-sm">
                <Link
                  href={`/admin/bots/${bot.botId}`}
                  data-selectable
                  className="break-words underline underline-offset-4"
                >
                  {bot.botName}
                </Link>
                <span data-selectable className="break-words">
                  {t('ownedBy', { owner: whoOf({ name: bot.ownerName, email: bot.ownerEmail }, bot.ownerId) })}
                </span>
                <span>
                  {t(`access.${bot.access}`)}
                  {bot.resting && ` · ${t('resting')}`}
                </span>
              </div>
              {canManage && <EndAccess botId={bot.botId} userId={userId} label={bot.botName} />}
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
