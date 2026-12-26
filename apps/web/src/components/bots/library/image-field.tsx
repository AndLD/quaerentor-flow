/* eslint-disable @next/next/no-img-element -- the picture is a few kilobytes of the service's own, already drawn to its size: nothing for Next's image service to do */
'use client'

import { useTranslations } from 'next-intl'
import { type ChangeEvent, type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** One picture of a bot's public profile, with the buttons that choose another and take it away. */
export function ImageField({
  testId,
  label,
  hint,
  url,
  wide = false,
  pending,
  notAnImage,
  onChoose,
  onRemove
}: {
  /** What the end-to-end specs find the field by, whatever its words are. */
  testId: string
  label: string
  hint: string
  /** The path of the picture now, none for a profile that has none. */
  url: string | null
  /** The shape of a cover; the image is a square. */
  wide?: boolean
  pending: boolean
  /** The file that was chosen is no picture the browser can read. */
  notAnImage: boolean
  onChoose: (file: File) => void
  onRemove: () => void
}): JSX.Element {
  const t = useTranslations('Bots.library.images')
  // A file that the storage lost shows nothing, as a profile with no picture does
  const [lost, setLost] = useState<string | null>(null)
  const shown = url !== null && url !== lost

  function choose(event: ChangeEvent<HTMLInputElement>): void {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (file !== undefined) onChoose(file)
    // The same file may be chosen again
    input.value = ''
  }

  return (
    <div className="grid gap-2" data-testid={testId}>
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap items-center gap-4">
        {shown ? (
          <img
            src={url}
            alt=""
            width={wide ? 180 : 64}
            height={wide ? 72 : 64}
            className={cn('shrink-0 rounded-md border object-cover', wide ? 'h-[72px] w-[180px]' : 'size-16')}
            onError={() => {
              setLost(url)
            }}
          />
        ) : (
          <span
            aria-hidden="true"
            className={cn(
              'shrink-0 rounded-md border border-dashed bg-muted/40',
              wide ? 'h-[72px] w-[180px]' : 'size-16'
            )}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50"
          >
            <label>
              {shown ? t('replace') : t('choose')}
              <input type="file" accept="image/*" className="sr-only" disabled={pending} onChange={choose} />
            </label>
          </Button>
          {url !== null && (
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onRemove}>
              {t('remove')}
            </Button>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {notAnImage && (
        <p role="alert" className="text-sm text-destructive">
          {t('notAnImage')}
        </p>
      )}
    </div>
  )
}
