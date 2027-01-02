import {
  FINISHED_RUN_STATES,
  sendsPost,
  RUN_STATE,
  REVIEW_STATE,
  RUN_TRIGGER,
  SETUP_STEP,
  SKIP_REASON,
  type RunDetail
} from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX, ReactNode } from 'react'
import { BreakdownCard } from '@/components/bots/runs/breakdown-card'
import { EmptyPreview } from '@/components/bots/runs/empty-preview'
import { KeptCard } from '@/components/bots/runs/kept-card'
import { RunFacts } from '@/components/bots/runs/run-facts'
import { ReviewCard } from '@/components/bots/runs/review-card'
import { RunPosts } from '@/components/bots/runs/run-posts'
import { RunProblemsCard } from '@/components/bots/runs/run-problems'
import { RunUpdates } from '@/components/bots/runs/run-updates'
import { RunsTitle } from '@/components/bots/runs/runs-title'
import { GuestFrame } from '@/components/bots/sharing/guest-frame'
import { ReadOnlyArea } from '@/components/bots/sharing/read-only-area'
import { NextStepCard } from '@/components/bots/test/next-step-card'
import { RefusedTopic } from '@/components/bots/test/refused-topic'
import { SamplePost } from '@/components/bots/test/sample-post'
import { TestPostCard } from '@/components/bots/test/test-post-card'
import { WiderRunCard } from '@/components/bots/test/wider-run-card'
import { WaitButton } from '@/components/bots/test/wait-button'
import { SetupMarks } from '@/components/guide/setup-mark'
import { ReportProblemLink } from '@/components/reports/report-problem-link'
import { nearestExample } from '@/lib/bots/nearest-example'
import { readBot, readBotSetup } from '@/lib/bots/read-bots'
import { isOwner, mayEdit, readStanding } from '@/lib/bots/read-standing'
import { readTestMode, readTestPost, readTestRefusal } from '@/lib/bots/read-test'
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
  const [detail, t, tTest, standing] = await Promise.all([
    readRun(botId, runId),
    getTranslations('Runs'),
    getTranslations('Test'),
    readStanding(botId)
  ])
  if (detail === null || standing === null) notFound()
  // The test mode is the owner's own, by their account and keys; a viewer sees the run and presses nothing (task 22.4)
  const owns = isOwner(standing)
  const edits = mayEdit(standing)
  const { run, topics, kept, posts, problems } = detail
  const timeZone = timeZoneName(account.timeZone)
  const unfinished = !FINISHED_RUN_STATES.includes(run.state)
  const preview = !sendsPost(run.trigger)
  // A preview that ran to its end and shows no post says why
  const emptyPreview =
    preview && posts.length === 0 && (run.state === RUN_STATE.Previewed || run.state === RUN_STATE.Rejected)
  const test = run.trigger === RUN_TRIGGER.Test
  const ownTest = test && owns
  // A test run writes its post by the template of a new channel, so it needs none of its own
  const hasChannel =
    emptyPreview &&
    run.state === RUN_STATE.Previewed &&
    (test || ((await readBotSetup(botId))?.configuration.destinations.length ?? 0) > 0)
  const chat =
    ownTest && run.state === RUN_STATE.Previewed && posts.length > 0 ? await readTestPost(botId, run.id) : null
  // A test run that the service failed leads to a sample post and an email once a test is possible; it counts as none of the user's
  const failed =
    ownTest && run.state === RUN_STATE.Failed
      ? await Promise.all([readBotSetup(botId), readTestMode()]).then(([setup, mode]) => ({ setup, mode }))
      : null
  // A test run that ended with a post, or with none, asks what is next
  const ended = ownTest && (run.state === RUN_STATE.Previewed || run.state === RUN_STATE.Rejected)
  const next = ended ? await Promise.all([readBot(botId), readTestMode()]) : null
  // After a post from the bot's own sources, the wider search is offered where a run of it can be made now
  const offersWider = ownTest && run.state === RUN_STATE.Previewed && !run.wider && (next?.[1].wider ?? false)
  // A test run whose topics were refused says which and why, while the bot's topics are still those
  const byTopic = run.skipReason === SKIP_REASON.TopicRefused || run.skipReason === SKIP_REASON.ProviderBlocked
  const refusal = ownTest && byTopic ? await readTestRefusal(botId) : undefined
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <RunsTitle href={`/app/bots/${botId}/runs`} back={t('toRuns')} title={t('run')} />
      <GuestFrame botId={botId} standing={standing} />
      <RunFacts run={run} timeZone={timeZone} />
      <ReportProblemLink page={`/app/bots/${botId}/runs/${run.id}`} botId={botId} runId={run.id} />
      <RunProblemsCard problems={problems} />
      {refusal !== undefined && <RefusedTopic botId={botId} refusal={refusal} />}
      {failed !== null && (
        <div className="grid gap-3">
          <p>{tTest('failed')}</p>
          {failed.setup !== null && <SamplePost example={nearestExample(failed.setup.configuration)} />}
          <WaitButton waiting={failed.mode.waiting} />
        </div>
      )}
      {test && unfinished && modelBusy(run) && <p role="status">{tTest('busy')}</p>}
      {unfinished && (
        <>
          <p role="status">{t('facts.inProgress')}</p>
          <RunUpdates />
        </>
      )}
      <Actions edits={edits}>
        {run.review?.state === REVIEW_STATE.Waiting ? (
          <ReviewCard botId={botId} runId={run.id} posts={posts} review={run.review} timeZone={timeZone} />
        ) : (
          <RunPosts
            botId={botId}
            runId={run.id}
            state={run.state}
            preview={preview}
            test={test}
            posts={posts}
            timeZone={timeZone}
            readers={problems.readers}
            empty={
              emptyPreview ? (
                <EmptyPreview botId={botId} run={run} topics={topics} hasChannel={hasChannel} timeZone={timeZone} />
              ) : undefined
            }
          />
        )}
      </Actions>
      {chat !== null && <TestPostCard botId={botId} runId={run.id} status={chat} fresh={endedLately(run)} />}
      {next !== null && next[0] !== null && (
        <NextStepCard bot={next[0].bot} mode={next[1]} empty={posts.length === 0} />
      )}
      {ownTest && (
        <SetupMarks
          steps={[
            SETUP_STEP.TestStarted,
            ...(run.state === RUN_STATE.Previewed && posts.length > 0 ? [SETUP_STEP.PostSeen] : [])
          ]}
        />
      )}
      {offersWider && <WiderRunCard botId={botId} />}
      <BreakdownCard topics={topics} />
      <KeptCard kept={kept} />
    </div>
  )
}

/** The posts of a run with the buttons that act on them, which a viewer sees as the text they are (task 22.4). */
function Actions({ edits, children }: { edits: boolean; children: ReactNode }): JSX.Element {
  return edits ? <>{children}</> : <ReadOnlyArea>{children}</ReadOnlyArea>
}

/** Whether the model of a test run has not answered at the first try: the run waits and tries again within minutes. */
function modelBusy({ stages }: RunDetail['run']): boolean {
  return stages.writing.busy === true || stages.writing.attempts > 1
}

/** Whether a run ended within the last minute, in which the runner sends a test post by itself. */
const endedLately = ({ updatedAt }: RunDetail['run']): boolean => Date.now() - Date.parse(updatedAt) < 60_000
