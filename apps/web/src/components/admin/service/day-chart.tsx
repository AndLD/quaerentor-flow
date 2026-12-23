import type { JSX } from 'react'

const WIDTH = 300
const HEIGHT = 48

/** A bar for each day, oldest first: the figures are in the text beside it, and each bar says its own on hover. */
export function DayChart({
  days,
  label
}: {
  days: readonly { readonly day: string; readonly value: number }[]
  label: string
}): JSX.Element {
  const most = Math.max(...days.map(({ value }) => value), 1)
  const step = WIDTH / Math.max(days.length, 1)
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      preserveAspectRatio="none"
      className="h-12 w-full fill-primary-accent"
    >
      {days.map(({ day, value }, index) => {
        const height = value === 0 ? 1 : Math.max((value / most) * HEIGHT, 2)
        return (
          <rect key={day} x={index * step + 1} y={HEIGHT - height} width={step - 2} height={height}>
            <title>{`${day}: ${String(value)}`}</title>
          </rect>
        )
      })}
    </svg>
  )
}
