'use client'

import { Fragment, type JSX, type ReactNode, useSyncExternalStore } from 'react'

/** How the page shows each tag of Telegram's HTML that a post is written with. */
const TAGS: Readonly<Record<string, (children: ReactNode, element: Element) => JSX.Element>> = {
  b: (children) => <b>{children}</b>,
  i: (children) => <i>{children}</i>,
  u: (children) => <u>{children}</u>,
  code: (children) => <code className="rounded bg-muted px-1">{children}</code>,
  blockquote: (children) => <blockquote className="border-l-2 border-primary-accent pl-2">{children}</blockquote>,
  'tg-spoiler': (children) => <span className="rounded bg-accent px-1">{children}</span>,
  a: (children, element) => (
    <a
      href={element.getAttribute('href') ?? undefined}
      target="_blank"
      rel="noreferrer nofollow ugc"
      className="text-primary-accent underline"
    >
      {children}
    </a>
  )
}

/** A quote is a block of the page, so the line break after it would show as an empty line. */
const textAfter = (node: CharacterData): string =>
  node.previousSibling?.nodeName === 'BLOCKQUOTE' ? node.data.replace(/^\n/, '') : node.data

function shown(node: Node, key: number): ReactNode {
  // A parsed text holds elements and character data only
  if (!(node instanceof Element)) return textAfter(node as CharacterData)
  const children = [...node.childNodes].map(shown)
  const show = TAGS[node.localName]
  // A tag that a post is never written with shows its text only
  return <Fragment key={key}>{show === undefined ? children : show(children, node)}</Fragment>
}

/** A text in Telegram's HTML as a channel shows it, made of the page's own elements: no HTML of the text is put in the page. */
export function TelegramText({ html }: { html: string }): JSX.Element {
  // The server has no DOMParser, and a page of a run opened by its address is drawn there first (found by the pass at phone width, 14.9): the
  // server draws a placeholder, and the browser the text
  const inBrowser = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false
  )
  if (!inBrowser) return <p className="text-sm text-muted-foreground">…</p>
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  return <div className="text-sm break-words whitespace-pre-line">{[...body.childNodes].map(shown)}</div>
}
