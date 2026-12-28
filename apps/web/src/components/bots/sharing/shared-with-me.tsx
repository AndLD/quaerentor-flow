import type { MyInvitation, SharedBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotFacts } from '@/components/bots/bot-facts'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { INVITATIONS_PATH } from '@/lib/session/areas'

/**
 * What other people gave the user (task 22.4): the invitations that wait for their answer, which nothing else lists for a person who signed up after the
 * invitation was made, and the bots shared with them, each with its owner and the access they have. Nothing at all while there are none.
 */
export function SharedWithMe({
  invitations,
  bots,
  timeZone
}: {
  invitations: readonly MyInvitation[]
  bots: readonly SharedBot[]
  timeZone: string
}): JSX.Element | null {
  const t = useTranslations('Sharing.withMe')
  if (invitations.length === 0 && bots.length === 0) return null
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {invitations.length > 0 && (
        <section aria-label={t('invitations')} className="grid gap-2" data-testid="my-invitations">
          <h3 className="text-sm font-medium">{t('invitations')}</h3>
          <ul className="grid gap-2">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="grid min-w-0 gap-1 rounded-md border p-3 wrap-anywhere">
                <p data-selectable>
                  {invitation.access === 'owner'
                    ? t('invitationOwner', { owner: invitation.ownerName, bot: invitation.botName })
                    : t('invitation', {
                        owner: invitation.ownerName,
                        bot: invitation.botName,
                        access: t(invitation.access)
                      })}
                </p>
                <Link
                  href={`${INVITATIONS_PATH}/${invitation.id}`}
                  className="tap-line w-fit font-medium underline underline-offset-4"
                >
                  {t('answer')}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bots.length > 0 && (
        <ul className="grid gap-4" data-testid="shared-bots">
          {bots.map((bot) => (
            <li key={bot.id} className="grid min-w-0 gap-3 rounded-md border p-4 wrap-anywhere">
              <Link href={`/app/bots/${bot.id}`} data-selectable className="text-lg font-medium">
                {bot.name}
              </Link>
              <p className="text-sm" data-selectable>
                {t('of', { owner: bot.ownerName, access: t(bot.access) })}
              </p>
              <BotFacts bot={bot} timeZone={timeZone} />
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
