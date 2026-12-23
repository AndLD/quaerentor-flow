'use client'

import {
  type AdminRunners,
  type RunnerBot,
  type RunnerBots,
  type RunnerGroupSummary,
  runnerBotsRequestSchema,
  runnerGroupChangeSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { type Column, DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

type Columns<Row> = [Column<Row>, ...Column<Row>[]]

/** The list of the group names that a field may take, so that a bot is moved to a group that is there or to a new one. */
const GROUP_NAMES = 'runner-group-names'

/** A bot's move to another group: the name of the group, and the button. */
function MoveBot({
  bot,
  group,
  onMoved
}: {
  bot: RunnerBot
  group: string
  onMoved: (botId: string) => void
}): JSX.Element {
  const t = useTranslations('AdminRunners')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [target, setTarget] = useState('')
  const move = useApiForm({
    schema: runnerGroupChangeSchema,
    send: (body) => api.PUT('/admin/runners/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: () => {
      onMoved(bot.id)
      router.refresh()
    }
  })
  return (
    <form
      noValidate
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (target !== group) void move.run({ group: target })
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          list={GROUP_NAMES}
          value={target}
          placeholder={t('groupPlaceholder')}
          aria-label={t('moveTo', { name: bot.name })}
          aria-invalid={move.invalid.length > 0 || undefined}
          autoComplete="off"
          className="w-40"
          onChange={(event) => {
            setTarget(event.target.value.trim())
          }}
        />
        <Button type="submit" variant="outline" size="sm" disabled={move.pending || target === '' || target === group}>
          <PendingLabel pending={move.pending} label={t('move')} pendingLabel={t('moving')} />
        </Button>
      </div>
      {move.invalid.length > 0 && <p className="text-sm text-destructive">{t('groupInvalid')}</p>}
      <FormFailure failure={move.failure} />
    </form>
  )
}

/** The bots of a group, asked for when the admin opens them: a page at a time, each with the move to another group. */
function GroupBots({ group, opensBots }: { group: string; opensBots: boolean }): JSX.Element {
  const t = useTranslations('AdminRunners')
  const [api] = useState(() => createApiClient())
  const [list, setList] = useState<RunnerBots | null>(null)
  const [opened, setOpened] = useState(false)
  const ask = useApiForm({
    schema: runnerBotsRequestSchema,
    send: (body) => api.POST('/admin/runners/{group}/bots', { params: { path: { group } }, body }),
    onSuccess: ({ after }, answer) => {
      setOpened(true)
      setList((current) =>
        after === undefined || current === null
          ? answer
          : { bots: [...current.bots, ...answer.bots], next: answer.next }
      )
    }
  })
  const columns: Columns<RunnerBot> = [
    {
      key: 'name',
      heading: t('bot'),
      cell: (bot) => (opensBots ? <Link href={`/admin/bots/${bot.id}`}>{bot.name}</Link> : bot.name)
    },
    { key: 'owner', heading: t('owner'), address: true, cell: (bot) => bot.owner?.email ?? '—' },
    { key: 'state', heading: t('state'), cell: (bot) => t(`botState.${bot.state}`) },
    {
      key: 'move',
      heading: t('moveHeading'),
      actions: true,
      cell: (bot) => (
        <MoveBot
          bot={bot}
          group={group}
          onMoved={(moved) => {
            setList((current) => current && { ...current, bots: current.bots.filter(({ id }) => id !== moved) })
          }}
        />
      )
    }
  ]
  return (
    <div className="grid gap-3">
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        aria-expanded={opened}
        disabled={ask.pending}
        onClick={() => {
          if (opened) setOpened(false)
          else if (list === null) void ask.run({})
          else setOpened(true)
        }}
      >
        <PendingLabel
          pending={ask.pending && list === null}
          label={t(opened ? 'hideBots' : 'showBots', { group })}
          pendingLabel={t('loading')}
        />
      </Button>
      <FormFailure failure={ask.failure} />
      {opened && list !== null && (
        <>
          {list.bots.length === 0 ? (
            <p className="text-muted-foreground">{t('noBots')}</p>
          ) : (
            <DataTable label={t('botsOf', { group })} columns={columns} rows={list.bots} rowKey={(bot) => bot.id} />
          )}
          {list.next !== null && (
            <Button
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={ask.pending}
              onClick={() => {
                void ask.run({ after: list.next })
              }}
            >
              <PendingLabel pending={ask.pending} label={t('more')} pendingLabel={t('loading')} />
            </Button>
          )}
        </>
      )}
    </div>
  )
}

/** One runner group: whether a runner takes its runs, its bots by state, its queues, and its bots on request. */
function GroupSection({ summary, opensBots }: { summary: RunnerGroupSummary; opensBots: boolean }): JSX.Element {
  const t = useTranslations('AdminRunners')
  const { group, up, bots, queues } = summary
  const columns: Columns<RunnerGroupSummary['queues'][number]> = [
    { key: 'name', heading: t('queue'), cell: (queue) => queue.name },
    ...(['waiting', 'active', 'delayed', 'failed', 'runners'] as const).map((count) => ({
      key: count,
      heading: t(`counts.${count}`),
      cell: (queue: RunnerGroupSummary['queues'][number]) => queue[count]
    }))
  ]
  const heading = `runner-${group}`
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4" aria-labelledby={heading}>
      <h2 id={heading} className="flex flex-wrap items-center gap-2 text-lg font-semibold">
        <span role="img" aria-label={t(up ? 'up' : 'down')} title={t(up ? 'up' : 'down')}>
          {up ? '🟢' : '🔴'}
        </span>
        <span className="break-all">{group}</span>
      </h2>
      <p>{t(up ? 'upLine' : 'downLine')}</p>
      <p className="text-sm text-muted-foreground">{t('bots', { active: bots.active, paused: bots.paused })}</p>
      {!up && bots.active > 0 && <p className="text-sm text-destructive">{t('waiting', { group })}</p>}
      {queues.length > 0 && (
        <DataTable label={t('queuesOf', { group })} columns={columns} rows={queues} rowKey={(queue) => queue.name} />
      )}
      <GroupBots group={group} opensBots={opensBots} />
    </section>
  )
}

/** The runner groups (task 13.12): which runner takes which bots, whether it is up, and the move of a bot to another group. */
export function RunnersPanel({ runners, opensBots }: { runners: AdminRunners; opensBots: boolean }): JSX.Element {
  const t = useTranslations('AdminRunners')
  return (
    <div className="grid gap-6">
      {!runners.reachable && <p className="text-destructive">{t('unreachable')}</p>}
      <datalist id={GROUP_NAMES}>
        {runners.groups.map(({ group }) => (
          <option key={group} value={group} />
        ))}
      </datalist>
      {runners.groups.map((summary) => (
        <GroupSection key={summary.group} summary={summary} opensBots={opensBots} />
      ))}
    </div>
  )
}
