'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const NOTHING = z.object({})

/** Takes a key of the service out of use, after asking once more, or puts one that is out back. */
export function KeyActions({ id, name, out }: { id: string; name: string; out: boolean }): JSX.Element {
  const t = useTranslations('AdminDashboard.service.key')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const params = { params: { path: { keyId: id } } }
  const change = useApiForm({
    schema: NOTHING,
    send: () =>
      out
        ? api.POST('/admin/service/keys/{keyId}/restore', params)
        : api.POST('/admin/service/keys/{keyId}/withdraw', params),
    onSuccess: () => {
      setConfirming(false)
      router.refresh()
    }
  })
  const label = out ? 'restore' : confirming ? 'confirmWithdraw' : 'withdraw'
  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant={confirming && !out ? 'destructive' : 'outline'}
        size="sm"
        disabled={change.pending}
        aria-label={t(`${label}Of`, { name })}
        onClick={() => {
          if (out || confirming) void change.run({})
          else setConfirming(true)
        }}
      >
        <PendingLabel pending={change.pending} label={t(label)} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={change.failure} />
    </div>
  )
}
