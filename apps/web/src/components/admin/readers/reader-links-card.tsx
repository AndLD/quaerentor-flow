'use client'

import type { ReaderBot, ReaderLanguageCode, ReaderLink } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { FoldedAtFirst } from '@/components/ui/fold'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { z } from 'zod'
import { ReaderLinkCopy } from './reader-link-copy'
import { ReaderLinkForm } from './reader-link-form'

/** What an admin may do with the links: read the list, and make, copy and cancel them. */
export interface ReaderLinkRights {
  readonly manage: boolean
}

/** One link of the list: its two buttons to copy, and "Cancel" after a question. */
function LinkActions({
  link,
  onCancelled
}: {
  link: ReaderLink
  onCancelled: (id: string) => void
}): JSX.Element | null {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const cancel = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/readers/links/{linkId}', { params: { path: { linkId: link.id } } }),
    onSuccess: () => {
      onCancelled(link.id)
    }
  })
  if (link.cancelledAt !== null || link.botDeleted) return null
  return (
    <div className="grid gap-3">
      <ReaderLinkCopy linkId={link.id} />
      <ConfirmedAction
        label={t('cancelLink')}
        question={t('cancelQuestion')}
        confirmLabel={t('cancelConfirm')}
        pending={cancel.pending}
        failure={cancel.failure}
        destructive
        onConfirm={() => {
          void cancel.run({})
        }}
      />
    </div>
  )
}

/**
 * The invitation links (task 27.3): the form that makes one, and the list of those made, with how many came by each, folded with its count in the
 * heading (I-240); a link just made is shown by the form, folded list or not. The code of a link is in no list:
 * the buttons ask for the addresses when they are pressed.
 */
export function ReaderLinksCard({
  links: read,
  bots,
  adminLanguage,
  rights,
  timeZone
}: {
  links: readonly ReaderLink[]
  bots: readonly ReaderBot[]
  adminLanguage: ReaderLanguageCode
  rights: ReaderLinkRights
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminReaders')
  const zoned = useZonedTime(timeZone)
  const [links, setLinks] = useState(read)
  const [api] = useState(() => createApiClient())
  const reload = async (): Promise<void> => {
    const answer = await api.GET('/admin/readers/links')
    if (answer.data !== undefined) setLinks(answer.data.links)
  }
  const nameOf = (code: ReaderLanguageCode): string => t(`languages.${code}`)
  const columns: [Column<ReaderLink>, ...Column<ReaderLink>[]] = [
    { key: 'bot', heading: t('linkColumns.bot'), cell: (link) => link.botName ?? t('forServiceShort') },
    { key: 'language', heading: t('linkColumns.language'), cell: (link) => nameOf(link.language) },
    { key: 'madeBy', heading: t('linkColumns.madeBy'), cell: (link) => link.madeBy ?? '—' },
    { key: 'made', heading: t('linkColumns.made'), cell: (link) => zoned.day(link.createdAt) },
    { key: 'came', heading: t('linkColumns.came'), cell: (link) => link.came },
    {
      key: 'state',
      heading: t('linkColumns.state'),
      cell: (link) =>
        t(`linkState.${link.cancelledAt !== null ? 'cancelled' : link.botDeleted ? 'botDeleted' : 'open'}`)
    },
    ...(rights.manage
      ? [
          {
            key: 'actions',
            heading: t('linkColumns.actions'),
            actions: true,
            cell: (link: ReaderLink) => (
              <LinkActions
                link={link}
                onCancelled={(id) => {
                  setLinks((current) =>
                    current.map((each) => (each.id === id ? { ...each, cancelledAt: new Date().toISOString() } : each))
                  )
                }}
              />
            )
          } satisfies Column<ReaderLink>
        ]
      : [])
  ]
  return (
    <SettingsCard title={t('linksTitle')} lead={t('linksLead')}>
      {rights.manage && (
        <ReaderLinkForm
          bots={bots}
          adminLanguage={adminLanguage}
          onMade={() => {
            void reload()
          }}
        />
      )}
      {links.length === 0 ? (
        <p className="text-muted-foreground">{t('noLinks')}</p>
      ) : (
        <FoldedAtFirst title={t('linksFold', { count: links.length })} clamped={false}>
          <DataTable label={t('linksTable')} columns={columns} rows={links} rowKey={(link) => link.id} />
        </FoldedAtFirst>
      )}
    </SettingsCard>
  )
}
