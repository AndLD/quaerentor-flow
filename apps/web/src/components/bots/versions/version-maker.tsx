import {
  VERSION_GUEST,
  VERSION_MAKER,
  type VersionAdmin,
  type VersionGuest,
  type VersionMaker as Maker
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'

const LABEL = {
  [VERSION_MAKER.User]: 'makerUser',
  [VERSION_MAKER.Admin]: 'makerAdmin',
  [VERSION_MAKER.Service]: 'makerService',
  [VERSION_MAKER.Unknown]: 'makerUnknown'
} as const

const GUEST_LABEL = { [VERSION_GUEST.Guest]: 'makerGuest', [VERSION_GUEST.Former]: 'makerFormerGuest' } as const

/**
 * Who made a version, and an automatic one marked so; the one of a version from before the maker was kept is not guessed. In the admin area (`inAdminArea`)
 * an admin's version names the admin whom the audit log gives (I-205), which the bot's user is never told: "an admin" is all they read.
 */
export function VersionMaker({
  maker,
  byGuest = null,
  admin,
  inAdminArea = false
}: {
  maker: Maker
  /** A guest of the bot made it (task 22.5): said as a guest, or as a former guest where their access is gone. */
  byGuest?: VersionGuest | null | undefined
  admin?: VersionAdmin | null | undefined
  inAdminArea?: boolean
}): JSX.Element {
  const t = useTranslations('BotVersions')
  const named = inAdminArea && maker === VERSION_MAKER.Admin
  return (
    <span
      data-maker={maker}
      className={
        maker === VERSION_MAKER.Service
          ? 'w-fit rounded-md bg-muted px-2 py-0.5 text-xs font-medium'
          : 'text-sm text-muted-foreground wrap-anywhere'
      }
    >
      {named && admin ? (
        <>
          {t('makerAdminNamed')}{' '}
          <Link href={`/admin/users/${admin.id}`} className="underline underline-offset-4" data-selectable>
            {admin.email ?? admin.id}
          </Link>
        </>
      ) : named ? (
        t('makerAdminUnnamed')
      ) : byGuest !== null && maker === VERSION_MAKER.User ? (
        t(GUEST_LABEL[byGuest])
      ) : (
        t(LABEL[maker])
      )}
    </span>
  )
}
