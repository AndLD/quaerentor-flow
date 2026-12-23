'use client'

import {
  contentEntryOf,
  type ContentEntry,
  type ContentState,
  type ContentStateList,
  setContentVisibilitySchema
} from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Modal, ModalCancel } from '@/components/ui/modal'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import type { Locale } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** What the admin who reads the page may do: switch the content, and see the hidden content on the website. */
export interface ContentRights {
  readonly visibility: boolean
  readonly preview: boolean
}

/** The public content of the website (task 14.14): each entry of the catalog, visible or hidden, who switched it last, and its switch. */
export function ContentPanel({
  entries: read,
  rights,
  timeZone
}: {
  entries: ContentStateList['entries']
  rights: ContentRights
  timeZone: string
}): JSX.Element {
  const [entries, setEntries] = useState(read)
  return (
    <div className="grid gap-6">
      {entries.map((state) => (
        <EntryCard
          key={state.key}
          entry={contentEntryOf(state.key)}
          state={state}
          rights={rights}
          timeZone={timeZone}
          onChanged={(changed) => {
            setEntries((current) => current.map((each) => (each === state ? changed : each)))
          }}
        />
      ))}
    </div>
  )
}

function EntryCard({
  entry,
  state,
  rights,
  timeZone,
  onChanged
}: {
  entry: ContentEntry
  state: ContentState
  rights: ContentRights
  timeZone: string
  onChanged: (state: ContentState) => void
}): JSX.Element {
  const t = useTranslations('AdminContent')
  const locale = useLocale() as Locale
  const { time } = useZonedTime(timeZone)
  const [asking, setAsking] = useState(false)
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: setContentVisibilitySchema,
    send: (body) => api.PUT('/admin/content/{key}', { params: { path: { key: entry.key } }, body }),
    onSuccess: (_body, changed) => {
      setAsking(false)
      onChanged(changed)
    }
  })
  const name = entry.name[locale]
  const where = `/${locale}${entry.path}`
  return (
    <SettingsCard title={name} lead={entry.description[locale]}>
      <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted-foreground">{t('kind')}</dt>
        <dd>{t(`kinds.${entry.kind}`)}</dd>
        <dt className="text-muted-foreground">{t('where')}</dt>
        <dd data-selectable>{where}</dd>
        <dt className="text-muted-foreground">{t('state')}</dt>
        <dd data-testid="content-state" className="font-medium">
          {state.visible ? t('visible') : t('hidden')}
        </dd>
        <dt className="text-muted-foreground">{t('changed')}</dt>
        <dd data-selectable>
          {state.changedAt === null
            ? t('neverChanged')
            : t('changedBy', { who: state.changedBy?.email ?? t('noOne'), when: time(state.changedAt) })}
        </dd>
      </dl>
      <FormFailure failure={asking ? null : form.failure} />
      <div className="flex flex-wrap gap-2">
        {rights.visibility &&
          (state.visible ? (
            <Button
              variant="outline"
              disabled={form.pending}
              onClick={() => {
                void form.run({ visible: false })
              }}
            >
              <PendingLabel pending={form.pending} label={t('hide')} pendingLabel={t('hiding')} />
            </Button>
          ) : (
            <Button
              onClick={() => {
                setAsking(true)
              }}
            >
              {t('makeVisible')}
            </Button>
          ))}
        {(rights.preview || state.visible) && (
          <Button asChild variant="outline">
            <Link href={entry.path}>{t('look')}</Link>
          </Button>
        )}
      </div>
      {asking && (
        <Modal
          title={t('confirmTitle', { name })}
          closeLabel={t('close')}
          onClose={() => {
            setAsking(false)
          }}
        >
          <p className="text-sm">{t('confirmText')}</p>
          <FormFailure failure={form.failure} />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={form.pending}
              onClick={() => {
                void form.run({ visible: true })
              }}
            >
              <PendingLabel pending={form.pending} label={t('confirm')} pendingLabel={t('making')} />
            </Button>
            <ModalCancel>{t('cancel')}</ModalCancel>
          </div>
        </Modal>
      )}
    </SettingsCard>
  )
}
