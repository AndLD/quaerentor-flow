import type { JSX } from 'react'
import { SignUpClosed } from '@/components/account/sign-up-closed'
import { SignUpForm } from '@/components/account/sign-up-form'
import { leaveIfSignedIn } from '@/lib/session/guards'
import { readSignInMethods } from '@/lib/session/sign-in-methods'
import { readSignUpStatus } from '@/lib/session/sign-up-status'

export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await leaveIfSignedIn(locale, null)
  const { google } = await readSignInMethods()
  return (await readSignUpStatus()).open ? <SignUpForm google={google} /> : <SignUpClosed />
}
