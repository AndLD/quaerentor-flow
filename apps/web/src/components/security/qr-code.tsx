import type { JSX } from 'react'
import { encode } from 'uqr'

/** The light edge around a QR code that its readers need, in modules. */
const QUIET_ZONE = 4

/** A QR code as a picture, dark on light in either theme: a reader takes no light code on a dark ground for granted. */
export function QrCode({ text, label }: { text: string; label: string }): JSX.Element {
  const { data, size } = encode(text, { border: QUIET_ZONE })
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : '')))
    .join('')
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      shapeRendering="crispEdges"
      className="size-48 rounded-md border bg-white"
    >
      <path d={path} fill="#000" />
    </svg>
  )
}
