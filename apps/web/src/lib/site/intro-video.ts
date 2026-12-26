import { siteVideoPathOf, type SiteWords } from '@quaerentor/contracts'
import { LOCALE_NAMES, type Locale } from '@/i18n/locales'

/** What the landing page's figure needs of the video that a language shows. */
export interface LandingVideo {
  readonly id: string
  readonly src: string
  readonly type: string
  readonly poster: string
  /** The subtitles of the page's language, when the admin set them for it. */
  readonly subtitles: { readonly src: string; readonly language: Locale; readonly label: string } | null
}

/** The video that the page's language shows, or none: the figure shows its picture then. A language shows one video at most. */
export function introVideoOf(videos: SiteWords['introVideos'], locale: Locale): LandingVideo | null {
  const found = videos.find(({ languages }) => languages.includes(locale))
  if (found === undefined) return null
  const subtitles = found.subtitles[locale]
  return {
    id: found.id,
    src: siteVideoPathOf(found.video),
    type: found.type,
    poster: siteVideoPathOf(found.poster),
    subtitles:
      subtitles === undefined
        ? null
        : { src: siteVideoPathOf(subtitles), language: locale, label: LOCALE_NAMES[locale] }
  }
}
