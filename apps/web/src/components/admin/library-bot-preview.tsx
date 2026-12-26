'use client'

import type { PublicBot, PublicBotRuns } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useRef, useState } from 'react'
import { PublicBotView } from '@/components/bots-library/public-bot-view'
import { createApiClient } from '@/lib/api/client'

/**
 * A bot as everyone would read it in the bots library (task 25.10), for the admin who decides whether it is public: the same page, from the same
 * public view as the cabinet's preview, read when the admin opens it. It has no action of a person (no thumb, no copy, no report), and its folds open as the public page's do, the list of the sources too.
 */
export function LibraryBotPreview({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('AdminBotsLibrary.preview')
  const [api] = useState(() => createApiClient())
  const [read, setRead] = useState<{ bot: PublicBot; runs: PublicBotRuns } | 'failed' | null>(null)
  const started = useRef(false)
  const open = (): void => {
    // Opened once reads once: a later toggle shows what was read
    if (started.current) return
    started.current = true
    const path = { params: { path: { botId } } }
    void Promise.all([
      api.GET('/admin/bots-library/{botId}/preview', path),
      api.GET('/admin/bots-library/{botId}/preview/runs', path)
    ]).then(
      ([bot, runs]) => {
        setRead(bot.data !== undefined && runs.data !== undefined ? { bot: bot.data, runs: runs.data } : 'failed')
      },
      () => {
        setRead('failed')
      }
    )
  }
  return (
    <details
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
      data-testid="library-bot-preview"
      onToggle={(event) => {
        if (event.currentTarget.open) open()
      }}
    >
      <summary className="w-fit cursor-pointer text-sm font-medium">{t('summary')}</summary>
      {read === null && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('loading')}
        </p>
      )}
      {read === 'failed' && (
        <p role="alert" className="text-sm text-destructive">
          {t('failed')}
        </p>
      )}
      {read !== null && read !== 'failed' && (
        <div className="min-w-0 pt-3">
          <PublicBotView bot={read.bot} runs={read.runs.runs} historyHidden={read.runs.hidden} titleAs="h4" />
        </div>
      )}
    </details>
  )
}
