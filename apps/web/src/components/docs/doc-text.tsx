import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { SITE_PATH } from '@/lib/site/pages'
import { docPieces } from '@/lib/site/docs'

/** A text of the documentation, with its links to other pages of it. */
export function DocText({ children }: { children: string }): JSX.Element {
  return (
    <>
      {docPieces(children).map((piece, index) =>
        piece.page === null ? (
          <span key={index}>{piece.text}</span>
        ) : (
          <Link key={index} href={`${SITE_PATH.Docs}/${piece.page}`} className="underline underline-offset-4">
            {piece.text}
          </Link>
        )
      )}
    </>
  )
}
