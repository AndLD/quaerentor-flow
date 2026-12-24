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
  send: (api: ReturnType<typeof createApiClient>, body: Body) => Promise<ApiOutcome & { data?: SiteChange }>,
  /** What the editor does once the body was kept, with the body: a list brought back to the shipped one shows it only then. */
  onKept?: (body: Body) => void
): { form: ApiForm; saved: boolean; edited: () => void } {
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema,
    send: (body) => {
      setSaved(false)
      return send(api, body)
    },
    onSuccess: async (body) => {
      onKept?.(body)
      // The save went through whether or not the server's copy could be ended: it ends by itself in a minute
      await refreshSiteWords().catch(() => false)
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
