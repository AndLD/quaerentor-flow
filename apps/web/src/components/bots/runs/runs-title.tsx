import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'

/** The title of a page of a bot's runs, with the way back. */
export function RunsTitle({ back, href, title }: { back: string; href: string; title: string }): JSX.Element {
  return (
    <header className="grid gap-2">
      <Link href={href} className="tap-line text-sm wrap-anywhere underline-offset-4 hover:underline">
        {back}
      </Link>
      <h1 data-selectable className="text-2xl font-semibold wrap-anywhere">
        {title}
      </h1>
    </header>
  )
}
