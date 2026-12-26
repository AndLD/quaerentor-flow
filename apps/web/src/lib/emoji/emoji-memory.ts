import { SKIN_TONES, type SkinTone } from './emoji-list'

const RECENT_KEY = 'quaerentor.recent-emoji'
const TONE_KEY = 'quaerentor.emoji-tone'

/** How many of the emoji used last the picker keeps. */
export const MAX_RECENT = 16

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // A browser that keeps nothing forgets the choice with the page
  }
}

/** The emoji chosen last in this browser, newest first. */
export function readRecentEmoji(): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(read(RECENT_KEY) ?? '[]')
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT)
      : []
  } catch {
    return []
  }
}

/** Puts an emoji first among the ones used last, and returns the list. */
export function rememberEmoji(emoji: string): readonly string[] {
  const next = [emoji, ...readRecentEmoji().filter((known) => known !== emoji)].slice(0, MAX_RECENT)
  write(RECENT_KEY, JSON.stringify(next))
  return next
}

/** The skin tone this browser chose for the emoji that have them. */
export function readSkinTone(): SkinTone {
  const tone = Number(read(TONE_KEY))
  return SKIN_TONES.find((known) => known === tone) ?? 0
}

export function rememberSkinTone(tone: SkinTone): void {
  write(TONE_KEY, String(tone))
}
