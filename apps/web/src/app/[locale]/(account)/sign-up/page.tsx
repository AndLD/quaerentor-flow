import type { JSX } from 'react'
import { SignUpForm } from '@/components/account/sign-up-form'
import { leaveIfSignedIn } from '@/lib/session/guards'
import { readSignInMethods } from '@/lib/session/sign-in-methods'

export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await leaveIfSignedIn(locale, null)
  const { google } = await readSignInMethods()
  return <SignUpForm google={google} />
}
