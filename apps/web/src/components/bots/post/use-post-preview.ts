import { type PostPreview, type PostPreviewRequest, postPreviewRequestSchema } from '@quaerentor/contracts'
import { useEffect, useState } from 'react'
import { createApiClient } from '@/lib/api/client'

/** How long the typing must rest before a preview is asked for. */
const REST_MS = 400

/** Why the preview shown is not of what the editor holds: the template is refused, or the API gives no answer. */
export const PREVIEW_FAULT = { Invalid: 'invalid', Unavailable: 'unavailable' } as const
export type PreviewFault = (typeof PREVIEW_FAULT)[keyof typeof PREVIEW_FAULT]

export interface ShownPreview {
  /** The messages of the last template that could be shown; none before the first answer. */
  readonly messages: PostPreview['messages'] | null
  readonly fault: PreviewFault | null
}

/** The messages a channel would get of the post, asked of the API again when what it is made from changes and then rests. */
export function usePostPreview(request: PostPreviewRequest): ShownPreview {
  const [api] = useState(() => createApiClient())
  const [preview, setPreview] = useState<ShownPreview>({ messages: null, fault: null })
  // The request is made anew at each render: its text tells whether anything in it changed
  const body = JSON.stringify(request)

  useEffect(() => {
    let replaced = false
    const show = (next: Partial<ShownPreview>): void => {
      if (!replaced) setPreview((current) => ({ ...current, ...next }))
    }
    const ask = async (): Promise<void> => {
      const parsed = postPreviewRequestSchema.safeParse(JSON.parse(body))
      if (!parsed.success) {
        show({ fault: PREVIEW_FAULT.Invalid })
        return
      }
      try {
        const { data, response } = await api.POST('/post-previews', { body: parsed.data })
        if (data !== undefined) show({ messages: data.messages, fault: null })
        else show({ fault: response.status === 400 ? PREVIEW_FAULT.Invalid : PREVIEW_FAULT.Unavailable })
      } catch {
        show({ fault: PREVIEW_FAULT.Unavailable })
      }
    }
    const timer = setTimeout(() => void ask(), REST_MS)
    return () => {
      replaced = true
      clearTimeout(timer)
    }
  }, [api, body])

  return preview
}
