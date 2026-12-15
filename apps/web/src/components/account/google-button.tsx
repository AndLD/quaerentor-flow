import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'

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
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1S8.7 5.7 12 5.7c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
            />
          </svg>
          {t('continue')}
        </a>
      </Button>
      <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        {t('or')}
      </p>
    </div>
  )
}
