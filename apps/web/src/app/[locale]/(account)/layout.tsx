import type { JSX, ReactNode } from 'react'
import { AccountShell } from '@/components/shell/account-shell'

export default function AccountLayout({ children }: { children: ReactNode }): JSX.Element {
  return <AccountShell>{children}</AccountShell>
}
