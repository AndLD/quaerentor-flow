import type { Locale } from '@/i18n/locales'
import { contentMediaPath } from './content-media'

/** The pictures and videos of the social project's page: files of `content-media/social-project`, served only to those who may see the page. */
export const SOCIAL_PROJECT_MEDIA = {
  cover: contentMediaPath('social-project', 'cover.webp'),
  intro: contentMediaPath('social-project', 'intro.mp4'),
  introPoster: contentMediaPath('social-project', 'intro-poster.webp'),
  videoPoster: contentMediaPath('social-project', 'video-poster.webp'),
  organisationLogo: contentMediaPath('social-project', 'organisation-logo.webp')
} as const

/**
 * The two-minute video about the project, on YouTube, for each language of the page: another version may come, and then only its id changes.
 * Both languages show the Ukrainian one for now.
 */
export const ABOUT_VIDEO_ID: Readonly<Record<Locale, string>> = { uk: '4dXGBVL6YLY', en: '4dXGBVL6YLY' }

/**
 * The host of the player: YouTube's own for embeds that set no cookie until the visitor plays. Nothing of it is loaded before the press (the
 * player component renders no frame until then); when a content security policy is added to the website, its `frame-src` names this host alone.
 */
export const VIDEO_EMBED_HOST = 'https://www.youtube-nocookie.com'

/** The page of the organisation's leader, who speaks in the video. */
export const LEADER_URL = 'https://www.rozvitok.com.ua/pro-lidera/'

/** The organisation's website and social media, where the project's posts and videos come out (the project has none of its own). */
export const ORGANISATION_LINKS = [
  { name: 'rozvitok.com.ua', href: 'https://www.rozvitok.com.ua/' },
  { name: 'YouTube', href: 'https://www.youtube.com/@Niknikppu' },
  { name: 'Facebook', href: 'https://www.facebook.com/PartiyaRozvytkuTaSocSprav' },
  { name: 'Instagram', href: 'https://www.instagram.com/partiya_rozvytku_ta_spravedlyv/' },
  { name: 'TikTok', href: 'https://www.tiktok.com/@partiya_spravedlivosti' },
  { name: 'X', href: 'https://x.com/KukurikaMykola' },
  { name: 'Threads', href: 'https://www.threads.com/@partiya_rozvytku_ta_spravedlyv' }
] as const

/** The ways the service helps the project, each with its title and text in the messages (`SocialProject.help.<key>`): a new one joins with a key and its words. */
export const HELP_KEYS = ['digests'] as const
