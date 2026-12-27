import { SITE_LANGUAGES, siteVideoPathOf, type SiteWords, type VideoShape } from '@quaerentor/contracts'
import { LOCALE_NAMES, type Locale } from '@/i18n/locales'

/** The proportions of the figure on a wide screen, and the widest and the narrowest a figure of a phone is: a video outside them is whole in the nearest. */
export const PLAYER_RATIO = { wide: 16 / 9, tallest: 9 / 16 } as const

/**
 * The width over the height of the player on a phone (I-229): the video's own, between the vertical 9:16 and the wide 16:9; one narrower or wider is
 * whole in the nearest of the two, on black. A video whose shape is not known is wide, as the figure always was.
 */
export function playerRatioOf(shape: VideoShape | null): number {
  if (shape === null) return PLAYER_RATIO.wide
  return Math.min(Math.max(shape.width / shape.height, PLAYER_RATIO.tallest), PLAYER_RATIO.wide)
}

/** What the landing page's figure needs of the video that a language shows. */
export interface LandingVideo {
  readonly id: string
  readonly src: string
  readonly type: string
  readonly poster: string
  /** The width over the height of the player on a phone: the video's own, kept within 9:16 and 16:9 (see `playerRatioOf`). */
  readonly ratio: number
  /** The subtitles of the page's language, when the admin set them for it. */
  readonly subtitles: { readonly src: string; readonly language: Locale; readonly label: string } | null
}

/** The video that the page's language shows, or none: the figure shows its picture then. A language shows one video at most. */
export function introVideoOf(videos: SiteWords['introVideos'], locale: Locale): LandingVideo | null {
  // A language whose texts are not written yet has no video: the languages that an admin may tick are the ones that the content has
  const language = SITE_LANGUAGES.find((known) => known === locale)
  const found = language === undefined ? undefined : videos.find(({ languages }) => languages.includes(language))
  if (found === undefined || language === undefined) return null
  const subtitles = found.subtitles[language]
  return {
    id: found.id,
    src: siteVideoPathOf(found.video),
    type: found.type,
    poster: siteVideoPathOf(found.poster),
    ratio: playerRatioOf(found.shape),
    subtitles:
      subtitles === undefined
        ? null
        : { src: siteVideoPathOf(subtitles), language: locale, label: LOCALE_NAMES[locale] }
  }
}
