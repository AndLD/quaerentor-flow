import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PostsPanel, PostStatistics } from '@/components/admin/posts-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readPosts, readPostStatistics } from '@/lib/admin/read-admin'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount, requireAdminPage } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`. */
function PostsTitle(): JSX.Element {
  const t = useTranslations('Admin.postsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The posts of every bot and their statistics (task 13.5). */
export default async function PostsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/posts'))
  const account = await requireAccount(locale, AREA_PATH.Admin)
  const [first, statistics] = await Promise.all([readPosts(), readPostStatistics()])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <PostsTitle />
      <PostStatistics statistics={statistics} />
      <PostsPanel
        first={first}
        timeZone={timeZoneName(account.timeZone)}
        rights={{
          takeDown: access.permissions.includes(PERMISSION.PostsTakedown),
          resend: access.permissions.includes(PERMISSION.PostsResend)
        }}
      />
    </div>
  )
}
