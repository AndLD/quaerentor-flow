import { CONTENT_ACCESS, CONTENT_KEY } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { HiddenContentNotice } from '@/components/site/hidden-content-notice'
import { readContentAccessOf, requireContent } from '@/lib/site/content'

/** The title; the page that an admin previews is not indexed, and the page that is hidden from the visitor has no metadata at all. */
export async function generateMetadata(): Promise<Metadata> {
  const access = await readContentAccessOf(CONTENT_KEY.SocialProject)
  if (access === null) return {}
  const t = await getTranslations('SocialProject')
  return {
    title: t('title'),
    ...(access === CONTENT_ACCESS.Preview && { robots: { index: false, follow: false } })
  }
}

/**
 * The page of the social project (task 14.2 builds its content). It is content of task 14.14: hidden until an admin makes it visible, then the
 * not-found page for a visitor, and for an admin who previews it the page under a notice. It is read at every request.
 */
export default async function SocialProjectPage(): Promise<JSX.Element> {
  const access = await requireContent(CONTENT_KEY.SocialProject)
  const t = await getTranslations('SocialProject')
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {access === CONTENT_ACCESS.Preview && <HiddenContentNotice />}
      <h1 className="text-brand text-3xl sm:text-4xl">{t('title')}</h1>
    </div>
  )
}
