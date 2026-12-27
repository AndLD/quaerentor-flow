'use client'

import { type BotGuest, type GuestAccessLevel, guestAccessLevelSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'

/** The people the bot is shared with: each with the access they have, a way to change it and a way to end it (task 22.4). */
export function GuestRows({
  botId,
  guests,
  onChanged
}: {
  botId: string
  guests: readonly BotGuest[]
  onChanged: () => Promise<void>
}): JSX.Element {
  const t = useTranslations('Sharing.window.people')
  const [api] = useState(() => createApiClient())
  const [failure, setFailure] = useState<Failure | null>(null)
  const [ending, setEnding] = useState<string | null>(null)

  async function act(run: () => Promise<{ readonly error?: unknown; readonly data?: unknown }>): Promise<void> {
    setFailure(null)
    try {
      const { data, error } = await run()
      if (data === undefined) setFailure(failureOf(error))
      else await onChanged()
    } catch {
      setFailure(NETWORK_FAILURE)
    }
  }

  return (
    <section aria-labelledby="share-people" className="grid gap-2">
      <h3 id="share-people" className="text-sm font-medium">
        {t('title')}
      </h3>
      {guests.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="grid gap-2" data-testid="guests">
          {guests.map((guest) => (
            <li
              key={guest.userId}
              className="grid min-w-0 gap-2 rounded-md border p-3 sm:grid-cols-[1fr_auto] sm:items-center"
            >
              <div className="grid gap-1">
                <p className="text-sm break-all" data-selectable>
                  {guest.label}
                </p>
                {guest.resting && <p className="text-xs text-muted-foreground">{t('resting')}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label={t('accessOf', { who: guest.label })}
                  value={guest.access}
                  className="w-auto"
                  onChange={(event) => {
                    const access: GuestAccessLevel = guestAccessLevelSchema.parse(event.target.value)
                    void act(() =>
                      api.PUT('/bots/{botId}/guests/{userId}', {
                        params: { path: { botId, userId: guest.userId } },
                        body: { access }
                      })
                    )
                  }}
                >
                  <option value="viewer">{t('viewer')}</option>
                  <option value="editor">{t('editor')}</option>
                  <option value="manager">{t('manager')}</option>
                </Select>
                {ending === guest.userId ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="border-destructive text-destructive"
                      onClick={() => {
                        setEnding(null)
                        void act(() =>
                          api.DELETE('/bots/{botId}/guests/{userId}', {
                            params: { path: { botId, userId: guest.userId } }
                          })
                        )
                      }}
                    >
                      {t('endYes', { who: guest.label })}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEnding(null)
                      }}
                    >
                      {t('endNo')}
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEnding(guest.userId)
                    }}
                  >
                    {t('end', { who: guest.label })}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <FormFailure failure={failure} />
    </section>
  )
}
