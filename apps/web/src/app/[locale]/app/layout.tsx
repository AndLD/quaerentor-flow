import type { JSX, ReactNode } from 'react'
import { CabinetTour } from '@/components/guide/cabinet-tour'
import { AreaShell } from '@/components/shell/area-shell'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

export default async function CabinetLayout({
  children,
  params
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  return (
    <AreaShell area={AREA_PATH.Cabinet} email={account.email}>
      {account.onboardingDone && !account.tourDone && <CabinetTour />}
      {children}
    </AreaShell>
  )
}
