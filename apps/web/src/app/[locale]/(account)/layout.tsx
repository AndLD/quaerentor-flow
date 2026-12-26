import type { JSX, ReactNode } from 'react'
import { CONTENT_KEY } from '@quaerentor/contracts'
import { AccountShell } from '@/components/shell/account-shell'
import { readContentAccessOf } from '@/lib/site/content'

export default async function AccountLayout({ children }: { children: ReactNode }): Promise<JSX.Element> {
  const botsLibrary = (await readContentAccessOf(CONTENT_KEY.BotsLibrary)) !== null
  return <AccountShell botsLibrary={botsLibrary}>{children}</AccountShell>
}
