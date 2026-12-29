'use client'

import type { ShownReaderLink } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'

type Which = 'telegram' | 'site'

/**
 * The two buttons of one invitation link, in this order: the address straight to Telegram, then the one through the website, each with a line that says
 * what the person will see (task 27.3). It is the part that a bot's page of channels uses again (27.4). A link made just now is given whole; a link of
 * the list is given by its id and its addresses are asked for when a button is pressed, since the list never carries a code.
 */
export function ReaderLinkCopy({ link, linkId }: { link?: ShownReaderLink; linkId?: string }): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const [copied, setCopied] = useState<Which | null>(null)
  const [pending, setPending] = useState(false)
  // Where the clipboard is not allowed, the address is shown to be copied by hand
  const [shown, setShown] = useState<string | null>(null)
  const [gone, setGone] = useState(false)

  async function addressesOf(): Promise<ShownReaderLink | null> {
    if (link !== undefined) return link
    if (linkId === undefined) return null
    const answer = await api.GET('/admin/readers/links/{linkId}', { params: { path: { linkId } } })
    return answer.data ?? null
  }

  async function copy(which: Which): Promise<void> {
    setCopied(null)
    setShown(null)
    setGone(false)
    setPending(true)
    try {
      const addresses = await addressesOf()
      if (addresses === null) {
        setGone(true)
        return
      }
      const address = which === 'telegram' ? addresses.telegramUrl : addresses.siteUrl
      try {
        await navigator.clipboard.writeText(address)
        setCopied(which)
      } catch {
        setShown(address)
      }
    } catch {
      setGone(true)
    } finally {
      setPending(false)
    }
  }

  const choices: readonly [Which, string, string][] = [
    ['telegram', t('copyTelegram'), t('copyTelegramLine')],
    ['site', t('copySite'), t('copySiteLine')]
  ]
  return (
    <div className="grid gap-3" data-testid="reader-link-copy">
      {choices.map(([which, label, line], index) => (
        <div key={which} className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={index === 0 ? 'default' : 'outline'}
              size="sm"
              className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
              disabled={pending}
              data-testid={`copy-${which}`}
              onClick={() => {
                void copy(which)
              }}
            >
              {label}
            </Button>
            {copied === which && (
              <span role="status" className="text-sm text-success-text">
                {t('copied')}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{line}</p>
        </div>
      ))}
      {shown !== null && (
        <div className="grid gap-1">
          <p role="alert" className="text-sm text-destructive">
            {t('copyFailed')}
          </p>
          <input
            readOnly
            value={shown}
            aria-label={t('addressLabel')}
            className="h-9 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
            onFocus={(event) => {
              event.currentTarget.select()
            }}
          />
        </div>
      )}
      {gone && (
        <p role="alert" className="text-sm text-destructive">
          {t('linkGone')}
        </p>
      )}
    </div>
  )
}
