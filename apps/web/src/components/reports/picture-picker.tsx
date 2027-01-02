'use client'

import { REPORT_RULES } from '@quaerentor/contracts'
import { XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type ChangeEvent, type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { reportImageOf } from '@/lib/avatar/avatar-image'

/** The pictures a person attaches to a message, as the JPEGs in base64 that the API takes, drawn again so that nothing of the camera's data leaves the device. */
export function PicturePicker({
  pictures,
  disabled,
  onChange,
  onReading
}: {
  pictures: readonly string[]
  disabled: boolean
  onChange: (pictures: string[]) => void
  /** Told when a picture is being drawn, so that the form is not sent without it. */
  onReading: (reading: boolean) => void
}): JSX.Element {
  const t = useTranslations('Reports')
  // The number of pictures there were when a file was refused: the warning goes once the pictures change, as a cleared form's do
  const [refusedAt, setRefusedAt] = useState<number | null>(null)
  const [reading, setReading] = useState(false)
  const notAnImage = refusedAt === pictures.length

  async function choose(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const input = event.currentTarget
    const files = [...(input.files ?? [])].slice(0, REPORT_RULES.picturesPerMessage - pictures.length)
    setRefusedAt(null)
    setReading(true)
    onReading(true)
    try {
      const drawn = await Promise.all(files.map((file) => reportImageOf(file)))
      onChange([...pictures, ...drawn])
    } catch {
      setRefusedAt(pictures.length)
    } finally {
      setReading(false)
      onReading(false)
    }
    // The same file may be chosen again
    input.value = ''
  }

  const full = pictures.length >= REPORT_RULES.picturesPerMessage
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {!full && (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50"
          >
            <label>
              {t('picture.add', { count: REPORT_RULES.picturesPerMessage })}
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                disabled={disabled || reading}
                onChange={(event) => void choose(event)}
              />
            </label>
          </Button>
        )}
        {full && (
          <p className="text-sm text-muted-foreground">
            {t('picture.full', { count: REPORT_RULES.picturesPerMessage })}
          </p>
        )}
      </div>
      {pictures.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {pictures.map((picture, place) => (
            <li key={picture} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- the picture is the person's own, not yet sent: there is no address for Next's image service */}
              <img
                src={`data:image/jpeg;base64,${picture}`}
                alt={t('picture.alt', { number: place + 1 })}
                className="h-24 max-w-full rounded-md border object-contain"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="absolute top-1 right-1"
                aria-label={t('picture.remove', { number: place + 1 })}
                disabled={disabled}
                onClick={() => {
                  onChange(pictures.filter((_each, other) => other !== place))
                }}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {notAnImage && (
        <p role="alert" className="text-sm text-destructive">
          {t('picture.notAnImage')}
        </p>
      )}
    </div>
  )
}
