import type { JSX, ReactNode } from 'react'

/** A part of a public page that is folded until the reader opens it: the long ones (the requests, the template, the exclusions, the sources), so that the page stays easy to read, at 360 px too. */
export function Fold({ id, title, children }: { id: string; title: string; children: ReactNode }): JSX.Element {
  return (
    <details className="min-w-0 rounded-lg border" data-testid={id}>
      <summary className="cursor-pointer p-3 font-medium break-words">{title}</summary>
      <div className="grid min-w-0 gap-3 border-t p-3 break-words">{children}</div>
    </details>
  )
}

/**
 * An address that its author typed: a link that search engines do not follow, when it is a plain web address; a text when it holds a variable of a
 * request, which is no address yet.
 */
export function TypedAddress({ address }: { address: string }): JSX.Element {
  const plain = /^https?:\/\//i.test(address) && !/[{}]/.test(address) && URL.canParse(address)
  return plain ? (
    <a
      href={address}
      rel="nofollow ugc noopener noreferrer"
      target="_blank"
      className="break-all underline underline-offset-4"
    >
      {address}
    </a>
  ) : (
    <code className="font-mono text-sm break-all">{address}</code>
  )
}

/** A name and its value, as a line of a list. */
export function Pair({ name, value }: { name: string; value: ReactNode }): JSX.Element {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm break-all text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  )
}
