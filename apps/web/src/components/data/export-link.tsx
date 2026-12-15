import { API_PREFIX } from '@quaerentor/contracts'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'

/** Where the API answers the export of the signed-in user's data, as a file to save. */
const EXPORT_HREF = `/${API_PREFIX}/account/export`

/** The export of the user's data: a plain link, so the browser saves what the API answers; no script holds the file. */
export function ExportLink({ label }: { label: string }): JSX.Element {
  return (
    <Button asChild variant="outline">
      <a href={EXPORT_HREF} download>
        {label}
      </a>
    </Button>
  )
}
