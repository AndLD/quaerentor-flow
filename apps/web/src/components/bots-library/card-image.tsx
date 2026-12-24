'use client'

/* eslint-disable @next/next/no-img-element -- the picture is the service's own, already cut to size: nothing for Next's image service to do */
import { type JSX, type ReactNode, useEffect, useRef, useState } from 'react'

/**
 * A picture of a bot with what stands in its place: when the file cannot be read (the file storage may be gone, and a path stays in the profile),
 * the fallback shows and no broken picture does.
 */
export function CardImage({
  src,
  className,
  fallback
}: {
  src: string
  className?: string
  fallback: ReactNode
}): JSX.Element {
  const [failed, setFailed] = useState(false)
  const image = useRef<HTMLImageElement>(null)
  // A picture that failed before the page woke up has no event to tell
  useEffect(() => {
    const { current } = image
    if (current?.complete === true && current.naturalWidth === 0) setFailed(true)
  }, [])
  if (failed) return <>{fallback}</>
  return (
    <img
      ref={image}
      src={src}
      alt=""
      loading="lazy"
      className={className}
      onError={() => {
        setFailed(true)
      }}
    />
  )
}
