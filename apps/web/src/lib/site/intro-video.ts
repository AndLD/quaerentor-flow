import { PLAYER_RATIO, playersOf, SITE_LANGUAGES, siteVideoPathOf, type SiteWords } from '@quaerentor/contracts'
import { LOCALE_NAMES, type Locale } from '@/i18n/locales'

/** What the landing page's figure needs of the video that a language shows. */
export interface LandingVideo {
  readonly id: string
  readonly src: string
  readonly type: string
  readonly poster: string
  /** The width over the height of the player on a computer and a tablet, and on a phone: the admin's choice or the one chosen beforehand (see `playersOf`). */
  readonly ratios: { readonly computer: number; readonly phone: number }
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
  const players = playersOf(found)
  return {
    id: found.id,
    src: siteVideoPathOf(found.video),
    type: found.type,
    poster: siteVideoPathOf(found.poster),
    ratios: { computer: PLAYER_RATIO[players.computer], phone: PLAYER_RATIO[players.phone] },
    subtitles:
      subtitles === undefined
        ? null
        : { src: siteVideoPathOf(subtitles), language: locale, label: LOCALE_NAMES[locale] }
  }
}
