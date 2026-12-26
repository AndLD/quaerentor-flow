'use client'

import { LEGAL_VERSION_STATUS, type LegalDocument, type LegalVersion, textInLanguage } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { localeOf } from '@/i18n/locales'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** Every version of a page, newest first: its status, when it takes or took effect, what it changed and how many users accepted it. */
export function LegalVersionList({
  document,
  versions,
  accepted,
  activeUsers,
  timeZone
}: {
  document: LegalDocument
  versions: readonly LegalVersion[]
  accepted: boolean
  activeUsers: number
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminLegal')
  const zoned = useZonedTime(timeZone)
  const locale = localeOf(useLocale())
  return (
    <ul aria-label={t('versions', { page: t(`documents.${document}`) })} className="grid gap-3">
      {versions.map((version) => (
        <li key={version.version} className="grid gap-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">{t('version', { version: version.version })}</span>
            <span className="text-sm text-muted-foreground">{t(`status.${version.status}`)}</span>
          </div>
          <span className="text-sm text-muted-foreground">
            {version.status === LEGAL_VERSION_STATUS.Scheduled
              ? t('takesEffect', { time: zoned.time(version.effectiveAt) })
              : t('tookEffect', { time: zoned.time(version.effectiveAt) })}
          </span>
          <p className="text-sm">
            {version.summary === null ? t('firstVersion') : textInLanguage(version.summary, locale)}
          </p>
          {accepted && (
            <span className="text-sm text-muted-foreground">
              {t('acceptedBy', { count: version.acceptedBy, users: activeUsers })}
            </span>
          )}
          {version.status === LEGAL_VERSION_STATUS.Scheduled && (
            <CancelVersion document={document} version={version.version} />
          )}
        </li>
      ))}
    </ul>
  )
}

/** Cancels a version that has not taken effect, after a confirmation. */
function CancelVersion({ document, version }: { document: LegalDocument; version: string }): JSX.Element {
  const t = useTranslations('AdminLegal')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const cancel = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/legal/{document}/{version}', { params: { path: { document, version } } }),
    onSuccess: () => {
      router.refresh()
    }
  })
  return (
    <ConfirmedAction
      label={t('cancel')}
      question={t('confirmCancel', { version })}
      confirmLabel={t('cancelNow')}
      pending={cancel.pending}
      failure={cancel.failure}
      destructive
      onConfirm={() => {
        void cancel.run({})
      }}
    />
  )
}
