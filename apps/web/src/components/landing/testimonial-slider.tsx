'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { type JSX, useRef } from 'react'
import { Button } from '@/components/ui/button'

/** A testimonial as the slider shows it: already in the page's language. */
export interface Quote {
  readonly name: string
  readonly text: string
  readonly photo?: string
}

/**
 * The testimonials in a horizontal row that snaps to a card: it scrolls by touch and by the two buttons, which step by a card (the
 * buttons show only when there is more than one).
 */
export function TestimonialSlider({ quotes }: { quotes: readonly Quote[] }): JSX.Element {
  const t = useTranslations('Landing.testimonials')
  const track = useRef<HTMLUListElement>(null)

  function step(direction: 1 | -1): void {
    // The buttons exist only while the row is mounted, so the ref is set whenever they are pressed
    const element = track.current as HTMLUListElement
    // The language's direction flips the scroll's sign by itself, so the buttons follow the page's reading order
    element.scrollBy({ left: direction * element.clientWidth, behavior: 'smooth' })
  }

  return (
    <div role="group" aria-roledescription="carousel" aria-label={t('slider')} className="flex flex-col gap-3">
      <ul
        ref={track}
        data-testid="testimonial-track"
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:thin]"
      >
        {quotes.map((quote) => (
          <li
            key={quote.name}
            data-testid="testimonial"
            aria-roledescription="slide"
            className="flex w-full shrink-0 snap-start flex-col gap-4 rounded-lg border p-5 sm:w-[28rem]"
          >
            <blockquote className="text-lg">{quote.text}</blockquote>
            <figure className="flex items-center gap-3">
              {quote.photo === undefined ? (
                <span
                  aria-hidden="true"
                  className="flex size-10 items-center justify-center rounded-full bg-muted font-semibold"
                >
                  {Array.from(quote.name)[0]}
                </span>
              ) : (
                <Image
                  src={quote.photo}
                  alt=""
                  width={40}
                  height={40}
                  unoptimized
                  className="size-10 rounded-full object-cover"
                />
              )}
              <figcaption className="font-medium">{quote.name}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      {quotes.length > 1 && (
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={t('previous')}
            onClick={() => {
              step(-1)
            }}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t('next')}
            onClick={() => {
              step(1)
            }}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  )
}
