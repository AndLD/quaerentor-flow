/** The kinds of media a post may carry, sent before its text. */
export const MediaKind = {
  Photo: 'photo',
  Video: 'video'
} as const

export type MediaKind = (typeof MediaKind)[keyof typeof MediaKind]
