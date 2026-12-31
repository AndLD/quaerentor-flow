// The terms of the bots library (task 25.1) that the store, the modules and the contracts share: what a bot's public profile may say and
// the states of the review that an admin may ask before a bot is public.

/** The state of the review of a bot (task 25.10): `none` is no review; a bot that waits or was rejected is not public. */
export const BOT_REVIEW_STATE = {
  None: 'none',
  Waiting: 'waiting',
  Approved: 'approved',
  Rejected: 'rejected'
} as const
export type BotReviewState = (typeof BOT_REVIEW_STATE)[keyof typeof BOT_REVIEW_STATE]

/** The colours of a cover that is no image: a fixed list, so that no page takes a colour from the user's text. */
export const COVER_COLOR = {
  Slate: 'slate',
  Red: 'red',
  Orange: 'orange',
  Amber: 'amber',
  Green: 'green',
  Teal: 'teal',
  Blue: 'blue',
  Indigo: 'indigo',
  Violet: 'violet',
  Pink: 'pink'
} as const
export type CoverColor = (typeof COVER_COLOR)[keyof typeof COVER_COLOR]

/** The most tags a bot has, and the longest tag. */
export const MAX_TAGS_OF_A_BOT = 10
export const MAX_TAG_LENGTH = 24

/** The longest description a bot's public profile has. */
export const MAX_PROFILE_DESCRIPTION_LENGTH = 1000

/** The most Telegram channels of a bot that its public page may show (I-243), and the longest name that its owner gives one. */
export const MAX_PUBLIC_CHANNELS = 10
export const MAX_PUBLIC_CHANNEL_NAME_LENGTH = 64

/** The folder of the files of the bots' public profiles in the file storage, beside the avatars'. */
export const BOT_IMAGE_FOLDER = 'bot-images'
