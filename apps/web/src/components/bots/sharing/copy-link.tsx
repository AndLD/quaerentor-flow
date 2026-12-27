'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'

/** The link of an invitation, shown to be selected and copied: the owner may send it themselves (task 22.4). */
export function CopyLink({ link, label }: { link: string; label?: string }): JSX.Element {
  const t = useTranslations('Sharing.window')
  const [copied, setCopied] = useState(false)
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      // The link is shown below, to be selected by hand
      setCopied(false)
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="copy-link"
          onClick={() => {
            void copy()
          }}
        >
          {label ?? t('copyLink')}
        </Button>
        {copied && (
          <span role="status" className="text-sm text-success-text">
            {t('copied')}
          </span>
        )}
      </div>
      <input
        readOnly
        value={link}
        aria-label={t('linkOf')}
        className="h-9 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
        data-testid="invitation-link"
        onFocus={(event) => {
          event.currentTarget.select()
        }}
      />
    </div>
  )
}
