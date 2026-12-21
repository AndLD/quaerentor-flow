import { FINISHED_RUN_STATES, PERMISSION } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { AdminRunPosts } from '@/components/admin/admin-run-posts'
import { ClearRunCard } from '@/components/admin/clear-run-card'
import { BreakdownCard } from '@/components/bots/runs/breakdown-card'
import { KeptCard } from '@/components/bots/runs/kept-card'
import { RunFacts } from '@/components/bots/runs/run-facts'
import { RunProblemsCard } from '@/components/bots/runs/run-problems'
import { RunUpdates } from '@/components/bots/runs/run-updates'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { adminPageAt } from '@/lib/admin/pages'
import { readBotRun } from '@/lib/admin/read-admin'
import { requireAdminPage } from '@/lib/session/guards'

const ADMIN_TIME_ZONE = 'UTC'

/** A run of any bot (task 13.4): how it went, its stages, its breakdown and its posts, and the clearing of it. */
export default async function AdminRunPage({
  params
}: {
  params: Promise<{ locale: string; botId: string; runId: string }>
}): Promise<JSX.Element> {
  const { locale, botId, runId } = await params
  const access = await requireAdminPage(locale, adminPageAt('/bots'))
  if (!access.permissions.includes(PERMISSION.RunsView)) notFound()
  const [detail, t] = await Promise.all([readBotRun(botId, runId), getTranslations('AdminBots')])
  if (detail === null) notFound()
  const { run, topics, kept, posts, problems } = detail
  const unfinished = !FINISHED_RUN_STATES.includes(run.state)
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <RunsTitle href={`/admin/bots/${botId}`} back={t('backToBot')} title={t('run')} />
      <RunFacts run={run} timeZone={ADMIN_TIME_ZONE} />
      <RunProblemsCard problems={problems} />
      {unfinished && (
        <>
          <p role="status">{t('inProgress')}</p>
          <RunUpdates />
        </>
      )}
      <AdminRunPosts posts={posts} />
      <BreakdownCard topics={topics} />
      <KeptCard kept={kept} />
      {access.permissions.includes(PERMISSION.RunsManage) && <ClearRunCard botId={botId} runId={runId} />}
    </div>
  )
}
