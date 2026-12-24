import type { MyLikes } from '@quaerentor/contracts'

/** Who looks at a bot's thumb: a visitor with no session, a signed-in user with what they liked, or nobody that can be told now. */
export const LIKE_VIEWER = { Visitor: 'visitor', User: 'user', Unavailable: 'unavailable' } as const

export type LikeViewer =
  | { readonly kind: typeof LIKE_VIEWER.Visitor }
  | { readonly kind: typeof LIKE_VIEWER.User; readonly likes: MyLikes }
  | { readonly kind: typeof LIKE_VIEWER.Unavailable }

/** What the thumb of one bot shows the viewer. */
export const THUMB = { SignIn: 'sign-in', Press: 'press', Own: 'own', Count: 'count' } as const
export type Thumb = (typeof THUMB)[keyof typeof THUMB]

/** The thumb of a bot for the viewer, and whether they liked it already. */
export function thumbOf(viewer: LikeViewer, botId: string): { thumb: Thumb; liked: boolean } {
  switch (viewer.kind) {
    case LIKE_VIEWER.Visitor:
      return { thumb: THUMB.SignIn, liked: false }
    case LIKE_VIEWER.Unavailable:
      return { thumb: THUMB.Count, liked: false }
    case LIKE_VIEWER.User:
      return viewer.likes.own.includes(botId)
        ? { thumb: THUMB.Own, liked: false }
        : { thumb: THUMB.Press, liked: viewer.likes.liked.includes(botId) }
  }
}

/** Where the thumb sits: on the page of a bot, as a button with a word, or on its card, as a thumb and the count. */
export const LIKE_PLACE = { Page: 'page', Card: 'card' } as const
export type LikePlace = (typeof LIKE_PLACE)[keyof typeof LIKE_PLACE]
