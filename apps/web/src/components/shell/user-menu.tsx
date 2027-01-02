'use client'

import type { Account } from '@quaerentor/contracts'
import {
  HouseIcon,
  LifeBuoyIcon,
  LogOutIcon,
  type LucideIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UserRoundCogIcon
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Avatar } from '@/components/settings/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Link } from '@/i18n/navigation'
import { FAILURE_TEXT } from '@/lib/forms/failure-text'
import { NETWORK_FAILURE } from '@/lib/forms/failure'
import { AREA_PATH, type AreaPath, REPORTS_PATH, SECURITY_PATH, SETTINGS_PATH } from '@/lib/session/areas'
import { useSignOut } from '@/lib/session/use-sign-out'

export type MenuAccount = Pick<Account, 'email' | 'name' | 'avatarUrl'>

/** The menu's item that leads to an area: the key of its text and its icon. */
const AREA_LINK: Readonly<Record<AreaPath, { text: 'cabinet' | 'adminArea'; icon: LucideIcon }>> = {
  [AREA_PATH.Cabinet]: { text: 'cabinet', icon: HouseIcon },
  [AREA_PATH.Admin]: { text: 'adminArea', icon: UserRoundCogIcon }
}

/** The header's avatar, and under it who is signed in, the way to the other area, their pages and the way out. */
export function UserMenu({
  account,
  otherArea
}: {
  account: MenuAccount
  /** The area the menu leads to from this one; none for a user of the cabinet whom the admin area does not open for. */
  otherArea?: AreaPath | undefined
}): JSX.Element {
  const t = useTranslations('Common')
  const errors = useTranslations('Errors')
  const { signOut, leaving, failed } = useSignOut('/sign-in')
  const { email, name, avatarUrl } = account
  const link = otherArea === undefined ? undefined : { href: otherArea, ...AREA_LINK[otherArea] }

  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* The menu closes when an item is chosen, so the failure is said beside the avatar */}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {errors(FAILURE_TEXT[NETWORK_FAILURE])}
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('account')}
          className="shrink-0 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Avatar url={avatarUrl} alt="" name={name} email={email} small />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {email !== null && (
            <>
              <DropdownMenuLabel data-selectable className="max-w-64 truncate">
                {email}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          {link !== undefined && (
            <DropdownMenuItem asChild>
              <Link href={link.href}>
                <link.icon aria-hidden="true" />
                {t(link.text)}
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href={SETTINGS_PATH}>
              <SettingsIcon aria-hidden="true" />
              {t('settings')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={SECURITY_PATH}>
              <ShieldCheckIcon aria-hidden="true" />
              {t('security')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={REPORTS_PATH}>
              <LifeBuoyIcon aria-hidden="true" />
              {t('reports')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={leaving}
            onSelect={() => {
              void signOut()
            }}
          >
            <LogOutIcon aria-hidden="true" />
            {t('signOut')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
