'use client'

import type { SiteVideoFile, SiteVideoFileKind } from '@quaerentor/contracts'
import { useRef, useState } from 'react'
import type { Failure } from '@/lib/forms/failure'
import { UploadStopped, uploadVideoFile } from '@/lib/site/intro-video-file'

/** What an upload came to: the file that the API kept, why it refused, or that the admin stopped it. */
export type UploadOutcome = { file: SiteVideoFile } | { failure: Failure } | { stopped: true }

/** The uploads of a form, one at a time, with the progress of the one that goes and a way to stop it. */
export function useVideoUpload(): {
  progress: number | null
  send: (kind: SiteVideoFileKind, file: Blob) => Promise<UploadOutcome>
  stop: () => void
} {
  const [progress, setProgress] = useState<number | null>(null)
  const controller = useRef<AbortController | null>(null)
  return {
    progress,
    stop: () => {
      controller.current?.abort()
    },
    send: async (kind, file) => {
      const own = new AbortController()
      controller.current = own
      setProgress(0)
      try {
        return await uploadVideoFile(kind, file, setProgress, own.signal)
      } catch (error) {
        if (error instanceof UploadStopped) return { stopped: true }
        throw error
      } finally {
        controller.current = null
        setProgress(null)
      }
    }
  }
}
