'use client'

import { usePathname } from 'next/navigation'
import type { JSX, ReactNode } from 'react'
import { isInvitePath } from '@/lib/readers/invite-path'

/** What every page of the website has but the page of an invitation, which is bare: its footer (task 27.5). */
export function UnlessInvitation({ children }: { children: ReactNode }): JSX.Element | null {
  return isInvitePath(usePathname()) ? null : <>{children}</>
}
