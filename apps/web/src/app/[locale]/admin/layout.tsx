import type { JSX, ReactNode } from 'react'
import { AreaShell } from '@/components/shell/area-shell'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

// The role that opens the admin area comes with phase 13: until then any signed-in person is let in, and it holds nothing yet
export default async function AdminLayout({
  children,
  params
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Admin)
  return (
    <AreaShell area={AREA_PATH.Admin} email={account.email}>
      {children}
    </AreaShell>
  )
}
