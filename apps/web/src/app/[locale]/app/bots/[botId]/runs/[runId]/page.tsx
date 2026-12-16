import { FINISHED_RUN_STATES, RUN_TRIGGER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { BreakdownCard } from '@/components/bots/runs/breakdown-card'
import { KeptCard } from '@/components/bots/runs/kept-card'
import { RunFacts } from '@/components/bots/runs/run-facts'
import { RunPosts } from '@/components/bots/runs/run-posts'
import { RunUpdates } from '@/components/bots/runs/run-updates'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { readRun } from '@/lib/bots/read-runs'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** One run of a bot: how it went, what became of its candidates and its post in each channel. */
export default async function RunPage({
  params
}: {
  params: Promise<{ locale: string; botId: string; runId: string }>
}): Promise<JSX.Element> {
  const { locale, botId, runId } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [detail, t] = await Promise.all([readRun(botId, runId), getTranslations('Runs')])
  if (detail === null) notFound()
  const { run, topics, kept, posts } = detail
  const timeZone = timeZoneName(account.timeZone)
  const unfinished = !FINISHED_RUN_STATES.includes(run.state)
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle href={`/app/bots/${botId}/runs`} back={t('toRuns')} title={t('run')} />
      <RunFacts run={run} timeZone={timeZone} />
      {unfinished && (
        <>
          <p role="status">{t('facts.inProgress')}</p>
          <RunUpdates />
        </>
      )}
      <RunPosts
        botId={botId}
        runId={run.id}
        state={run.state}
        preview={run.trigger === RUN_TRIGGER.Preview}
        posts={posts}
        timeZone={timeZone}
      />
      <BreakdownCard topics={topics} />
      <KeptCard kept={kept} />
    </div>
  )
}
