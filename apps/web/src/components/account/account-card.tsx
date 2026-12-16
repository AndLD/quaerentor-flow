import type { JSX, ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'

/** The card every account page sits in: its heading, a line that says what to do, the form, and the links to the other pages. */
export function AccountCard({
  title,
  lead,
  footer,
  children
}: {
  title: string
  lead?: string
  footer: ReactNode
  children: ReactNode
}): JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {lead !== undefined && <CardDescription>{lead}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
      <CardFooter>{footer}</CardFooter>
    </Card>
  )
}
