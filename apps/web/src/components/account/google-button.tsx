import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { GoogleMark } from './google-mark'

/**
 * The way in with Google (task 12.12): a plain link to the API, which sends the browser through the user pool to Google and back to the
 * cabinet, or to `next`. The account pages show it only in an environment that has the sign-in with Google.
 */
export function GoogleButton({ next = null }: { next?: string | null }): JSX.Element {
  const t = useTranslations('Google')
  const locale = useLocale()
  const query = new URLSearchParams({ locale, ...(next !== null && { next }) })
  return (
    <div className="mb-4 grid gap-4">
      <Button asChild variant="outline" className="w-full">
        <a href={`/api/session/google?${query.toString()}`}>
          <GoogleMark />
          {t('continue')}
        </a>
      </Button>
      <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        {t('or')}
      </p>
    </div>
  )
}
