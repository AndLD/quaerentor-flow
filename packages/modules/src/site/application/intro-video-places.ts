import {
  INTRO_DEVICE,
  SITE_LANGUAGES,
  type IntroDevice,
  type IntroLanguagePlaces,
  type IntroPlace,
  type IntroVideo,
  type PublicIntroPlaces,
  type PublicIntroVideo
} from '@quaerentor/contracts'

// What each language of the website shows on each device (I-235), worked out of the list of videos and of the places that were kept beside it. The shared
// video of a language is the one whose `languages` name it, which is what the version before kept, so that the list is read there as it always was; the
// places keep the rest: another video for a device, and the player of each device.

const NONE: IntroPlace = { video: null, player: null }

/**
 * The places of every language, as they are now. A language with no entry in the kept places has none of its own; where nothing was kept at all (a list
 * that was saved before I-235) the language takes the two players that its video had, so that the website looks as it did. A video of its own that is
 * gone, that is the shared one, or that a language with no shared video names, is read as none: the device shows the shared video.
 */
export function placesOf(
  videos: readonly IntroVideo[],
  kept: readonly IntroLanguagePlaces[] | null
): IntroLanguagePlaces[] {
  return SITE_LANGUAGES.map((language) => {
    const shared = videos.find(({ languages }) => languages.includes(language))
    const own = kept?.find((places) => places.language === language)
    const place = (device: IntroDevice): IntroPlace => {
      if (kept === null) {
        return {
          video: null,
          player:
            shared === undefined ? null : device === INTRO_DEVICE.Computer ? shared.computerPlayer : shared.phonePlayer
        }
      }
      const found = own?.[device] ?? NONE
      const another = found.video !== null && found.video !== shared?.id && videos.some(({ id }) => id === found.video)
      return { video: shared !== undefined && another ? found.video : null, player: found.player }
    }
    return { language, computer: place(INTRO_DEVICE.Computer), phone: place(INTRO_DEVICE.Phone) }
  })
}

/**
 * The list with the two players that the version before I-235 kept for each video: the ones of its first shared language, so that going back to that
 * version shows what the page shows. They are not read by this one.
 */
export function withLegacyPlayers(videos: readonly IntroVideo[], places: readonly IntroLanguagePlaces[]): IntroVideo[] {
  return videos.map((video) => {
    const first = places.find(({ language }) => video.languages.includes(language))
    return { ...video, computerPlayer: first?.computer.player ?? null, phonePlayer: first?.phone.player ?? null }
  })
}

/** The video that a device of a language shows: its own, or the shared one; none where the language shows the picture. */
export function shownOn(
  videos: readonly IntroVideo[],
  places: IntroLanguagePlaces,
  device: IntroDevice
): IntroVideo | undefined {
  const shared = videos.find(({ languages }) => languages.includes(places.language))
  const own = places[device].video
  return own === null ? shared : videos.find(({ id }) => id === own)
}

/** What the landing page needs: the videos that some place shows, and the two places of each language that shows one. */
export function publicIntroOf(
  videos: readonly IntroVideo[],
  places: readonly IntroLanguagePlaces[]
): { introVideos: PublicIntroVideo[]; introPlaces: PublicIntroPlaces[] } {
  const introPlaces: PublicIntroPlaces[] = []
  const used = new Set<string>()
  for (const each of places) {
    const computer = shownOn(videos, each, INTRO_DEVICE.Computer)
    const phone = shownOn(videos, each, INTRO_DEVICE.Phone)
    if (computer === undefined || phone === undefined) continue
    used.add(computer.id).add(phone.id)
    introPlaces.push({
      language: each.language,
      computer: { video: computer.id, player: each.computer.player },
      phone: { video: phone.id, player: each.phone.player }
    })
  }
  const introVideos = videos
    .filter(({ id }) => used.has(id))
    .map(({ id, type, video, shape, poster, subtitles }) => ({ id, type, video, shape, poster, subtitles }))
  return { introVideos, introPlaces }
}
