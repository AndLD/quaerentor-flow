'use client'

import type { SiteChange } from '@quaerentor/contracts'
import { useState } from 'react'
import type { z } from 'zod'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { type ApiForm, type ApiOutcome, useApiForm } from '@/lib/forms/use-api-form'
import { refreshSiteWords } from '@/lib/site/refresh-site-words'

/**
 * The save of one group of the website's words (task 14.10): the body is checked by the contract's schema, sent, and then the server's kept copy of
 * the landing page's words is ended, so that the change shows at once. `saved` tells that the last save went through, until the next edit.
 */
export function useSiteSave<Body>(
  schema: z.ZodType<Body>,
  send: (api: ReturnType<typeof createApiClient>, body: Body) => Promise<ApiOutcome & { data?: SiteChange }>
): { form: ApiForm; saved: boolean; edited: () => void } {
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema,
    send: (body) => send(api, body),
    onSuccess: async () => {
      await refreshSiteWords()
      setSaved(true)
      router.refresh()
    }
  })
  return {
    form,
    saved,
    edited: () => {
      setSaved(false)
    }
  }
}
