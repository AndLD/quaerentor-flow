'use client'

import { type AdminBuying, BUYING, type BuyingPosition, setBuyingSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

const POSITIONS = [BUYING.Closed, BUYING.Tagged, BUYING.Everyone] as const satisfies readonly BuyingPosition[]

/**
 * The switch of buying (task 17.3): its three positions, the tag whose people may buy while it is open for a tag, and who set it last and when. It
 * holds at once: while it is closed the prices are shown and nobody can pay, by the API too.
 */
export function BuyingPanel({ initial, timeZone }: { initial: AdminBuying; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminBuying')
  const { time } = useZonedTime(timeZone)
  const name = useId()
  const tagId = useId()
  const [saved, setSaved] = useState(initial)
  const [position, setPosition] = useState<BuyingPosition>(initial.position)
  const [tag, setTag] = useState(initial.tag?.id ?? initial.tags[0]?.id ?? '')
  const api = createApiClient()
  const form = useApiForm({
    schema: setBuyingSchema,
    send: (body) => api.PUT('/admin/billing/buying', { body }),
    onSuccess: (_body, answer) => {
      setSaved(answer)
    }
  })
  const noTag = position === BUYING.Tagged && tag === ''
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run({ position, tagId: position === BUYING.Tagged ? tag : null })
        }}
      >
        {!saved.liveStore && (
          <p data-testid="no-live-store" className="text-sm font-medium text-amber-700 dark:text-amber-400">
            {t('noLiveStore')}
          </p>
        )}
        <p data-testid="buying-now" role="status" className="text-sm font-medium">
          {saved.position === BUYING.Tagged
            ? t('now.tagged', { tag: saved.tag?.title ?? t('noTagLeft') })
            : t(`now.${saved.position}`)}
        </p>
        <fieldset className="grid gap-2">
          <legend className="sr-only">{t('title')}</legend>
          {POSITIONS.map((each) => (
            <label key={each} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name={name}
                value={each}
                checked={position === each}
                onChange={() => {
                  setPosition(each)
                }}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="grid gap-0.5">
                <span className="font-medium">{t(`positions.${each}.name`)}</span>
                <span className="text-muted-foreground">{t(`positions.${each}.text`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {position === BUYING.Tagged && (
          <div className="grid gap-1">
            <label htmlFor={tagId} className="text-sm font-medium">
              {t('tag')}
            </label>
            {saved.tags.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('noTags')}</p>
            ) : (
              <select
                id={tagId}
                value={tag}
                onChange={(event) => {
                  setTag(event.target.value)
                }}
                className="h-9 rounded-md border bg-background px-2 text-sm"
              >
                {saved.tags.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <p data-testid="buying-changed" className="text-xs text-muted-foreground wrap-anywhere">
          {saved.changedAt === null
            ? t('neverChanged')
            : t('changed', { who: saved.changedBy?.email ?? t('someone'), when: time(saved.changedAt) })}
        </p>
        <FormFailure failure={form.failure} />
        <div>
          <Button type="submit" disabled={form.pending || noTag}>
            <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
          </Button>
        </div>
      </form>
    </SettingsCard>
  )
}
