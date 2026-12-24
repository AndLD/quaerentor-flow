import { CONTENT_ACCESS, type ContentAccessKind } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import type { JSX } from 'react'
import { HiddenContentNotice } from '@/components/site/hidden-content-notice'
import { socialProjectTranslator } from '@/lib/site/social-project-texts'
import { SocialProjectPage } from './social-project-page'

/** The title; the page that an admin previews is not indexed. */
export async function socialProjectMetadata(access: ContentAccessKind): Promise<Metadata> {
  const t = await socialProjectTranslator()
  return {
    title: t('title'),
    ...(access === CONTENT_ACCESS.Preview && { robots: { index: false, follow: false } })
  }
}

/** The page of the social project for those who may open it: under a notice for an admin who previews it. */
export function SocialProjectRoute({ access }: { access: ContentAccessKind }): JSX.Element {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      {access === CONTENT_ACCESS.Preview && <HiddenContentNotice />}
      <SocialProjectPage />
    </div>
  )
}
