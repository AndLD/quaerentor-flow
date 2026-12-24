import { COVER_COLOR, type CoverColor } from '@quaerentor/contracts'

/** The classes of each colour of a cover, written whole so that the stylesheet has them; the fixed list of the contracts is all a page ever takes. */
export const COVER_CLASSES: Readonly<Record<CoverColor, string>> = {
  [COVER_COLOR.Slate]: 'bg-slate-500',
  [COVER_COLOR.Red]: 'bg-red-500',
  [COVER_COLOR.Orange]: 'bg-orange-500',
  [COVER_COLOR.Amber]: 'bg-amber-500',
  [COVER_COLOR.Green]: 'bg-green-600',
  [COVER_COLOR.Teal]: 'bg-teal-600',
  [COVER_COLOR.Blue]: 'bg-blue-600',
  [COVER_COLOR.Indigo]: 'bg-indigo-600',
  [COVER_COLOR.Violet]: 'bg-violet-600',
  [COVER_COLOR.Pink]: 'bg-pink-500'
}

/** What a bot with no cover has: a neutral one. */
export const NO_COVER_CLASSES = 'bg-muted'
