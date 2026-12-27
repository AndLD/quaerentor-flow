'use client'

import type { AdminBotDetail, AdminBotSources, AdminGuest, Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'
import { BotSourcesCard } from '@/components/admin/bot-sources-card'
import { BotGuestsCard } from '@/components/admin/guests-cards'
import { FixedItemsHelp } from '@/components/bots/fixed-items-help'
import { RunSummary } from '@/components/bots/runs/run-summary'
import { useZonedTime } from '@/lib/time/use-zoned-time'

const NOTHING = z.object({})

/** A bot of any user: who owns it, what it is set to, the pause, the resume and the run now, and its newest runs. */
export function BotPanel({
  detail,
  runs,
  sources,
  guests,
  canManage,
  canSwitchSources,
  timeZone
}: {
  detail: AdminBotDetail
  /** None when the admin may not see runs. */
  runs: Run[] | null
  /** The sources of the bot's search; none when the admin may not see them. */
  sources: AdminBotSources | null
  /** The guests of the bot (task 22.5). */
  guests: readonly AdminGuest[]
  canManage: boolean
  /** Whether the admin may switch a source on or off. */
  canSwitchSources: boolean
  /** The admin's own, in which the runs' times are shown. */
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminBots')
  const { bot, configuration } = detail
  const { time: when } = useZonedTime(timeZone)
  return (
    <div className="grid gap-6">
      <SettingsCard selectable title={bot.name} lead={t('ownerLine')}>
        <p data-selectable className="text-sm break-words">
          <Link href={`/admin/users/${bot.owner.id}`} className="underline underline-offset-4">
            {bot.owner.email ?? bot.owner.id}
          </Link>
        </p>
        <p data-selectable className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span>
            {t(`state.${bot.state}`)}
            {bot.pauseReason !== undefined && `, ${t(`pausedBy.${bot.pauseReason}`)}`}
          </span>
          <span>{t('runnerGroup', { group: bot.runnerGroup })}</span>
          <span>{t('version', { version: bot.version })}</span>
        </p>
        <Link
          href={`/admin/bots/${bot.id}/versions`}
          className="tap-line w-fit underline underline-offset-4"
          data-testid="bot-versions-link"
        >
          {t('versionsLink')}
        </Link>
      </SettingsCard>
      {canManage && <ControlsCard bot={bot} />}
      <SettingsCard title={t('configuration')} lead={t('configurationLead')}>
        <ul data-selectable className="grid gap-1 text-sm">
          <li className="break-words">
            {t('topics', { names: configuration.topics.map(({ name }) => name).join(', ') })}
          </li>
          <li className="break-words">{t('tags', { tags: configuration.tags.join(', ') || '—' })}</li>
          <li className="break-words">{t('channels', { channels: configuration.channels.join(', ') || '—' })}</li>
          <li className="break-words">
            {t('itemLimit', { limit: configuration.itemLimit })}
            {configuration.topics.some(({ itemLimit }) => itemLimit !== undefined) &&
              t('topicLimits', {
                limits: configuration.topics
                  .filter(({ itemLimit }) => itemLimit !== undefined)
                  .map(({ name, itemLimit }) => `${name}: ${String(itemLimit)}`)
                  .join(', ')
              })}
          </li>
          <li>{t('schedule', { times: configuration.schedule.times.join(', '), zone: configuration.timeZone })}</li>
          <li>
            {configuration.reviewBeforePublishing
              ? t('review', {
                  hours: configuration.reviewRules.waitHours,
                  noExpiry: String(configuration.reviewRules.noExpiry),
                  atEnd: configuration.reviewRules.atEnd,
                  freeItems: String(configuration.reviewRules.freeItems)
                })
              : t('reviewOff')}
          </li>
          <li className="flex items-center gap-1">
            {t('fixedItems', { count: configuration.fixedItems })}
            <FixedItemsHelp />
          </li>
        </ul>
      </SettingsCard>
      <BotGuestsCard botId={bot.id} guests={guests} canManage={canManage} />
      {sources !== null && <BotSourcesCard botId={bot.id} read={sources} canSwitch={canSwitchSources} />}
      {runs !== null && (
        <SettingsCard title={t('runs')} lead={t('runsLead')}>
          {runs.length === 0 ? (
            <p className="text-sm">{t('noRuns')}</p>
          ) : (
            <ul className="grid gap-3">
              {runs.map((run) => (
                <li key={run.id} className="grid gap-1">
                  <Link href={`/admin/bots/${bot.id}/runs/${run.id}`} data-selectable className="font-medium">
                    {when(run.createdAt)}
                  </Link>
                  <RunSummary run={run} timeZone={timeZone} />
                </li>
              ))}
            </ul>
          )}
        </SettingsCard>
      )}
    </div>
  )
}

/** Pause, resume and run now: each is the owner's own, so the schedule follows and a run counts against the owner's runs of the 24 hours. */
function ControlsCard({ bot }: { bot: AdminBotDetail['bot'] }): JSX.Element {
  const t = useTranslations('AdminBots')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const path = { params: { path: { botId: bot.id } } }
  const refreshed = (): void => {
    router.refresh()
  }
  const pause = useApiForm({
    schema: NOTHING,
    send: () => api.PUT('/admin/bots/{botId}/pause', path),
    onSuccess: refreshed
  })
  const resume = useApiForm({
    schema: NOTHING,
    send: () => api.PUT('/admin/bots/{botId}/resume', path),
    onSuccess: refreshed
  })
  const run = useApiForm({
    schema: NOTHING,
    send: () => api.POST('/admin/bots/{botId}/runs', path),
    onSuccess: refreshed
  })
  const forms = [pause, resume, run]
  const busy = forms.some(({ pending }) => pending)
  return (
    <SettingsCard title={t('controls')} lead={t('controlsLead')}>
      <div className="flex flex-wrap gap-2">
        {bot.state === 'active' ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              void pause.run({})
            }}
          >
            <PendingLabel pending={pause.pending} label={t('pause')} pendingLabel={t('working')} />
          </Button>
        ) : (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              void resume.run({})
            }}
          >
            <PendingLabel pending={resume.pending} label={t('resume')} pendingLabel={t('working')} />
          </Button>
        )}
        <Button
          disabled={busy}
          onClick={() => {
            void run.run({})
          }}
        >
          <PendingLabel pending={run.pending} label={t('runNow')} pendingLabel={t('working')} />
        </Button>
      </div>
      {forms.map((form, index) => (
        <FormFailure key={index} failure={form.failure} />
      ))}
    </SettingsCard>
  )
}
