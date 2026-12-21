import { FINISHED_RUN_STATES, RUN_STATE, RUN_TRIGGER } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { BreakdownCard } from '@/components/bots/runs/breakdown-card'
import { EmptyPreview } from '@/components/bots/runs/empty-preview'
import { KeptCard } from '@/components/bots/runs/kept-card'
import { RunFacts } from '@/components/bots/runs/run-facts'
import { RunPosts } from '@/components/bots/runs/run-posts'
import { RunProblemsCard } from '@/components/bots/runs/run-problems'
import { RunUpdates } from '@/components/bots/runs/run-updates'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { readBotSetup } from '@/lib/bots/read-bots'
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
  const { run, topics, kept, posts, problems } = detail
  const timeZone = timeZoneName(account.timeZone)
  const unfinished = !FINISHED_RUN_STATES.includes(run.state)
  const preview = run.trigger === RUN_TRIGGER.Preview
  // A preview that ran to its end and shows no post says why
  const emptyPreview =
    preview && posts.length === 0 && (run.state === RUN_STATE.Previewed || run.state === RUN_STATE.Rejected)
  const hasChannel =
    emptyPreview &&
    run.state === RUN_STATE.Previewed &&
    ((await readBotSetup(botId))?.configuration.destinations.length ?? 0) > 0
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle href={`/app/bots/${botId}/runs`} back={t('toRuns')} title={t('run')} />
      <RunFacts run={run} timeZone={timeZone} />
      <RunProblemsCard problems={problems} />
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
        preview={preview}
        posts={posts}
        timeZone={timeZone}
        empty={
          emptyPreview ? (
            <EmptyPreview botId={botId} run={run} topics={topics} hasChannel={hasChannel} timeZone={timeZone} />
          ) : undefined
        }
      />
      <BreakdownCard topics={topics} />
      <KeptCard kept={kept} />
    </div>
  )
}
