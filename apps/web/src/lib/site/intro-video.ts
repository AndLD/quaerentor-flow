import {
  INTRO_DEVICE,
  PLAYER_RATIO,
  playerOf,
  SITE_LANGUAGES,
  siteVideoPathOf,
  type IntroDevice,
  type SiteWords
} from '@quaerentor/contracts'
import { LOCALE_NAMES, type Locale } from '@/i18n/locales'

/** What the landing page's figure needs of the video that a language shows on one device. */
export interface LandingPlace {
  readonly id: string
  readonly src: string
  readonly type: string
  readonly poster: string
  /** The width over the height of the player: the admin's choice for this language and device, or the one chosen beforehand (see `playerOf`). */
  readonly ratio: number
  /** The subtitles of the page's language, when the admin set them for this video. */
  readonly subtitles: { readonly src: string; readonly language: Locale; readonly label: string } | null
}

/** What the figure has: the place of a computer and a tablet (the page from the breakpoint `sm` on) and that of a phone, which may show the same video. */
export type LandingVideo = Readonly<Record<IntroDevice, LandingPlace>>

/** The video that the page's language shows on each device, or none: the figure shows its picture then. A language shows one video on a device. */
export function introVideoOf(
  videos: SiteWords['introVideos'],
  places: SiteWords['introPlaces'],
  locale: Locale
): LandingVideo | null {
  // A language whose texts are not written yet has no video: the languages that an admin may tick are the ones that the content has
  const language = SITE_LANGUAGES.find((known) => known === locale)
  const shown = places.find((each) => each.language === language)
  if (shown === undefined || language === undefined) return null
  const placeOf = (device: IntroDevice): LandingPlace | null => {
    const found = videos.find(({ id }) => id === shown[device].video)
    if (found === undefined) return null
    const subtitles = found.subtitles[language]
    return {
      id: found.id,
      src: siteVideoPathOf(found.video),
      type: found.type,
      poster: siteVideoPathOf(found.poster),
      ratio: PLAYER_RATIO[playerOf(device, shown[device].player, found.shape)],
      subtitles:
        subtitles === undefined
          ? null
          : { src: siteVideoPathOf(subtitles), language: locale, label: LOCALE_NAMES[locale] }
    }
  }
  const computer = placeOf(INTRO_DEVICE.Computer)
  const phone = placeOf(INTRO_DEVICE.Phone)
  return computer === null || phone === null ? null : { computer, phone }
}
