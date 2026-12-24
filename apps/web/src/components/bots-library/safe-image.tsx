'use client'

/* eslint-disable @next/next/no-img-element -- a picture of the service's own, already small: nothing for Next's image service to do */
import { type JSX, type ReactNode, useEffect, useRef, useState } from 'react'

/**
 * A picture of the service's file storage, or what stands in its place when it cannot be read: a picture's path is kept after its file is
 * gone (and with no file storage no file is ever read), so a page never shows a broken picture. The fallback shows from the first paint when
 * the browser already failed the picture before the page woke up.
 */
export function SafeImage({
  src,
  alt,
  className,
  fallback
}: {
  src: string | null
  alt: string
  className?: string
  fallback: ReactNode
}): JSX.Element {
  const [failed, setFailed] = useState(false)
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const { current } = image
    if (current?.complete === true && current.naturalWidth === 0) setFailed(true)
  }, [src])
  if (src === null || failed) return <>{fallback}</>
  return (
    <img
      ref={image}
      src={src}
      alt={alt}
      className={className}
      onError={() => {
        setFailed(true)
      }}
    />
  )
}
