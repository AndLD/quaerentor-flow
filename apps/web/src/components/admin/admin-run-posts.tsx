import type { RunPost } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** A run's post in each channel, read-only: where it stands and how many messages are in the channel; the take-down and the resend are on the posts page. */
export function AdminRunPosts({ posts }: { posts: RunPost[] }): JSX.Element {
  const t = useTranslations('Runs.posts')
  const admin = useTranslations('AdminBots')
  return (
    <SettingsCard title={t('title')} lead={admin('postsLead')}>
      {posts.length === 0 ? (
        <p>{t('none')}</p>
      ) : (
        <ul className="grid gap-3">
          {posts.map((post) => (
            <li key={post.destinationId} data-selectable className="grid gap-1">
              <p className="font-medium break-words">{post.channel}</p>
              <p className="text-sm">{t(`state.${post.state}`)}</p>
              <p className="text-sm text-muted-foreground">
                {t('reached', { sent: post.messages.filter(({ sent }) => sent).length, total: post.messages.length })}
              </p>
              {post.error !== undefined && <p className="text-sm break-words text-destructive">{post.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
