'use client'

import { type ContentState, setContentVisibilitySchema } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Modal, ModalCancel } from '@/components/ui/modal'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** What the admin who reads the page may do: switch the content, and see the hidden content on the website. */
export interface ContentRights {
  readonly visibility: boolean
  readonly preview: boolean
}

/**
 * An entry of the catalog as the page shows it: its state, and its words and its place in the language of the page, which the server gives so
 * that the catalog itself is in no chunk of the browser.
 */
export interface ContentItem {
  readonly state: ContentState
  readonly kind: 'page' | 'section'
  readonly name: string
  readonly description: string
  readonly path: string
}

/** The public content of the website (task 14.14): each entry of the catalog, visible or hidden, who switched it last, and its switch. */
export function ContentPanel({
  items: read,
  rights,
  timeZone
}: {
  items: readonly ContentItem[]
  rights: ContentRights
  timeZone: string
}): JSX.Element {
  const [items, setItems] = useState(read)
  return (
    <div className="grid gap-6">
      {items.map((item) => (
        <EntryCard
          key={item.state.key}
          item={item}
          rights={rights}
          timeZone={timeZone}
          onChanged={(changed) => {
            setItems((current) => current.map((each) => (each === item ? { ...item, state: changed } : each)))
          }}
        />
      ))}
    </div>
  )
}

function EntryCard({
  item,
  rights,
  timeZone,
  onChanged
}: {
  item: ContentItem
  rights: ContentRights
  timeZone: string
  onChanged: (state: ContentState) => void
}): JSX.Element {
  const t = useTranslations('AdminContent')
  const { state, name, description, path, kind } = item
  const locale = useLocale()
  const { time } = useZonedTime(timeZone)
  const [asking, setAsking] = useState(false)
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: setContentVisibilitySchema,
    send: (body) => api.PUT('/admin/content/{key}', { params: { path: { key: state.key } }, body }),
    onSuccess: (_body, changed) => {
      setAsking(false)
      onChanged(changed)
    }
  })
  const where = `/${locale}${path}`
  return (
    <SettingsCard title={name} lead={description}>
      <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted-foreground">{t('kind')}</dt>
        <dd>{t(`kinds.${kind}`)}</dd>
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
            : state.changedBy === null
              ? time(state.changedAt)
              : t('changedBy', { who: state.changedBy.email ?? t('noOne'), when: time(state.changedAt) })}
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
            <Link href={path}>{t('look')}</Link>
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
