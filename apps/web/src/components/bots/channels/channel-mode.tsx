'use client'

import {
  type Bot,
  DESTINATION_MODE,
  type Destination,
  type DestinationMode,
  updateBotSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { leavesNoneLive, withMode } from '@/lib/bots/channel-mode'
import { useTrySettings } from '@/lib/bots/use-try-settings'
import { useApiForm } from '@/lib/forms/use-api-form'

const MODES = [DESTINATION_MODE.Live, DESTINATION_MODE.Test, DESTINATION_MODE.Off] as const
const NOTHING = z.object({})
const BUTTON = 'h-auto min-h-9 whitespace-normal'

interface ChannelModeProps {
  readonly bot: Bot
  readonly destination: Destination
  /** What the destination is called to the user: its address, or "your private chat". */
  readonly name: string
  /** The bot's readers get its posts through this destination, the digest, so switching it off does not leave the bot with nobody to post to (task 27.4). */
  readonly readersGet?: boolean
  /** How many readers a test post of this destination reaches besides its owner's own chat: the line beside the button says it, and none says nothing (I-238). */
  readonly readerCount?: number | null
  /** The owner's own chat is joined, so that the test post goes to it too; false where only the readers get it. */
  readonly ownChat?: boolean
  readonly onChanged: (bot: Bot) => void
}

/**
 * What a destination gets (task 21.14): live, a test or nothing, switched at once as a new version of the bot, and for a test the button
 * that sends it a post. The last live destination is switched off after a question.
 */
export function ChannelMode({
  bot,
  destination,
  name,
  readersGet = false,
  readerCount: counted = 0,
  ownChat = true,
  onChanged
}: ChannelModeProps): JSX.Element {
  const t = useTranslations('Bots.channels.mode')
  const [api] = useState(() => createApiClient())
  const [asked, setAsked] = useState<DestinationMode | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const { body: tries } = useTrySettings(bot.id)
  const { configuration, version } = bot
  const { id: destinationId, mode } = destination
  // The readers get the test post of a digest too, which is said before the press, in the hint and after it, and never asked (I-238)
  // While the number is asked for, the button waits: nobody presses it before the line can say who gets the post
  const readerCount = counted ?? 0
  const toReaders = mode === DESTINATION_MODE.Test && readerCount > 0

  const change = useApiForm({
    schema: updateBotSchema,
    send: (body) => api.PUT('/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer) => {
      setAsked(null)
      setRunId(null)
      onChanged(answer)
    }
  })
  const post = useApiForm({
    schema: NOTHING,
    send: () =>
      api.POST('/bots/{botId}/destinations/{destinationId}/test-post', {
        params: { path: { botId: bot.id, destinationId } },
        body: tries
      }),
    onSuccess: (_body, run) => {
      setRunId(run.id)
    }
  })

  const switchTo = (next: DestinationMode): void => {
    if (next === mode) return
    if (!(readersGet && next === DESTINATION_MODE.Off) && leavesNoneLive(configuration, destination, next)) {
      setAsked(next)
      return
    }
    void change.run({ version, configuration: withMode(configuration, destinationId, next) })
  }

  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label={t('label', { channel: name })} className="flex flex-wrap gap-2">
        {MODES.map((option) => (
          <Button
            key={option}
            role="radio"
            aria-checked={option === mode}
            variant={option === mode ? 'default' : 'outline'}
            className={BUTTON}
            disabled={change.pending}
            onClick={() => {
              switchTo(option)
            }}
          >
            {t(option)}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{toReaders ? t('testHintReaders') : t(`${mode}Hint`)}</p>
      {asked !== null && (
        <div role="group" aria-label={t('lastLive', { channel: name })} className="grid gap-3">
          <p className="text-sm">{t('lastLive', { channel: name })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className={BUTTON}
              disabled={change.pending}
              onClick={() => void change.run({ version, configuration: withMode(configuration, destinationId, asked) })}
            >
              <PendingLabel pending={change.pending} label={t('yes')} pendingLabel={t('working')} />
            </Button>
            <Button
              variant="ghost"
              className={BUTTON}
              disabled={change.pending}
              onClick={() => {
                setAsked(null)
              }}
            >
              {t('no')}
            </Button>
          </div>
        </div>
      )}
      {mode === DESTINATION_MODE.Test && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            className={BUTTON}
            disabled={post.pending || counted === null}
            onClick={() => {
              setRunId(null)
              void post.run({})
            }}
          >
            <PendingLabel pending={post.pending} label={t('post')} pendingLabel={t('posting')} />
          </Button>
          {toReaders && <p className="text-sm">{t(ownChat ? 'reach' : 'reachReaders', { count: readerCount })}</p>}
          {runId !== null && (
            <Link
              href={`/app/bots/${bot.id}/runs/${runId}`}
              className="tap-line text-sm underline-offset-4 hover:underline"
            >
              {t('seeRun')}
            </Link>
          )}
        </div>
      )}
      <FormStatus
        text={
          runId === null
            ? null
            : toReaders
              ? t(ownChat ? 'postedReaders' : 'postedOnlyReaders', { count: readerCount })
              : t('posted', { channel: name })
        }
      />
      <FormFailure failure={change.failure ?? post.failure} />
    </div>
  )
}
