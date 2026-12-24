import { COVER_COLOR, type CoverColor } from '@quaerentor/contracts'

/** The colours of a cover that is no image, in the order the page offers them. */
export const COVER_COLORS: readonly CoverColor[] = Object.values(COVER_COLOR)

/** The classes of each colour, written out whole so that the stylesheet has them: a class built from a word would be dropped. */
export const COVER_COLOR_CLASS: Readonly<Record<CoverColor, string>> = {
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
