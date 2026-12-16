import type { JSX } from 'react'
import { SignInForm } from '@/components/account/sign-in-form'
import { leaveIfSignedIn } from '@/lib/session/guards'
import { localPathOf } from '@/lib/session/local-path'
import { noticeOf } from '@/lib/session/notice'
import { readSignInMethods } from '@/lib/session/sign-in-methods'

export default async function SignInPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ next?: string; notice?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const { next, notice } = await searchParams
  // Only a path of this site is gone to: any other address in `next` is ignored
  const target = localPathOf(next)
  await leaveIfSignedIn(locale, target)
  const { google } = await readSignInMethods()
  return <SignInForm next={target} notice={noticeOf(notice)} google={google} />
}
