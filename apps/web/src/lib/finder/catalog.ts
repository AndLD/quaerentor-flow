import {
  ALARM_SUBJECT,
  BOT_STANDING,
  CONTENT_KEY,
  type BotStandingAccess,
  type ContentKey,
  type Limits,
  PERMISSION,
  type Permission
} from '@quaerentor/contracts'
import { FINDER_AREA } from './types'

// The entries of the header's search (I-246). Only server code imports this file: what names a page, a card or a permission is in no chunk that a
// browser loads, which gets the cut list. The texts of an entry are in the messages under `Finder.entries.<its key>`, in the six languages.
//
// HOW AN ENTRY IS ADDED (the test `finder-wholeness` says what is still missing):
//   1. a page: one `page` entry here, and `Finder.entries.<key>` with `name`, `text` and `words` in each of the six message files;
//   2. a card or a field that is worth a link: one entry with an `anchor` in English, the `id` of the element on its page (a `SettingsCard` takes
//      it as `id`), and `anchorIn`, the file that holds that `id`; its texts are as a page's;
//   3. what it asks for: an admin entry holds the permissions of its page from `ADMIN_PAGES` and `also` where the card asks for more; a cabinet
//      entry names the least `role` in a bot, the `plan` limit that must not be zero, and the `opened` switch of the service where it needs one.

/** The common part of an entry: the card or field it leads to, and the file that holds the anchor, which the wholeness test reads. */
interface Anchored {
  /** The `id` of the element: lasting, in English, the same in every language, so that a link to it can be sent to someone. */
  readonly anchor?: string
  /** The file of `src` that holds the element with this `id`. */
  readonly anchorIn?: string
}

export interface AdminEntry extends Anchored {
  readonly area: typeof FINDER_AREA.Admin
  /** The path after `/admin`, as `ADMIN_PAGES` has it. */
  readonly page: string
  /** Permissions of which any one is asked besides the page's own, where a card is for those who can change something. */
  readonly also?: readonly Permission[]
}

export interface CabinetEntry extends Anchored {
  readonly area: typeof FINDER_AREA.Cabinet
  /** The path after `/app`, or after `/app/bots/<id>` for an entry that belongs to a bot. */
  readonly page: string
  /** Whether it is a place of a bot, which the user reaches through the bot. */
  readonly bot?: true
  /** The least that the user must be to the bot. */
  readonly role?: BotStandingAccess
  /** A limit of the user's plan that must not be zero. */
  readonly plan?: keyof Limits
  /** A public content that an admin switched on. */
  readonly opened?: ContentKey
  /** Whether the history of a bot's versions must be open to its users (the contracts' switch `BOT_HISTORY_FOR_USERS`). */
  readonly history?: true
  /** The whole path after the language, for a page that is outside the cabinet, such as the bots library's; `page` then only names the entry. */
  readonly elsewhere?: string
}

export type FinderEntry = AdminEntry | CabinetEntry

/** The key of an entry's texts, made of its area, its page and its anchor: `admin-defaults-presets`, `cabinet-bot-search-topics`. */
export const entryKey = (entry: FinderEntry): string =>
  [
    entry.area,
    ...(entry.area === FINDER_AREA.Cabinet && entry.bot === true ? ['bot'] : []),
    ...entry.page.split('/'),
    entry.anchor
  ]
    .filter((part): part is string => part !== undefined && part !== '')
    .join('-')

/** The subjects of the alarm chat's cards, in the order of the page. */
const ALARM_SUBJECTS = Object.values(ALARM_SUBJECT)

const admin = (page: string, rest: Omit<AdminEntry, 'area' | 'page'> = {}): AdminEntry => ({
  area: FINDER_AREA.Admin,
  page,
  ...rest
})
const cabinet = (page: string, rest: Omit<CabinetEntry, 'area' | 'page'> = {}): CabinetEntry => ({
  area: FINDER_AREA.Cabinet,
  page,
  ...rest
})
const ofBot = (page: string, rest: Omit<CabinetEntry, 'area' | 'page' | 'bot'>): CabinetEntry =>
  cabinet(page, { bot: true, ...rest })

const { Viewer, Editor, Manager, Owner } = BOT_STANDING

/** The admin area's entries: a page for each page of its menu, and the cards worth a link. */
export const ADMIN_ENTRIES: readonly AdminEntry[] = [
  admin(''),
  admin('/dashboard'),
  admin('/dashboard', { anchor: 'queues', anchorIn: 'components/admin/dashboard-overview.tsx' }),
  admin('/roles'),
  admin('/admins'),
  admin('/users'),
  admin('/readers'),
  admin('/deletions'),
  admin('/signup'),
  admin('/signup', {
    anchor: 'switches',
    anchorIn: 'components/admin/signup-panel.tsx',
    also: [PERMISSION.SignupManage]
  }),
  admin('/signup', {
    anchor: 'admit-next',
    anchorIn: 'components/admin/admit-next-card.tsx',
    also: [PERMISSION.WaitlistApprove, PERMISSION.SignupManage]
  }),
  admin('/bots'),
  admin('/bots-library'),
  admin('/posts'),
  admin('/queues'),
  admin('/runners'),
  admin('/data-requests'),
  admin('/data-requests', {
    anchor: 'domains',
    anchorIn: 'components/admin/data-requests-panel.tsx',
    also: [PERMISSION.RequestsView]
  }),
  admin('/outside-sources'),
  admin('/outside-sources', {
    anchor: 'fetching-servers',
    anchorIn: 'components/admin/outside-sources/fetching-servers-manager.tsx',
    also: [PERMISSION.FetchersManage]
  }),
  admin('/search'),
  admin('/search', {
    anchor: 'take-sources',
    anchorIn: 'components/admin/outlets-take-card.tsx',
    also: [PERMISSION.OutletsManage]
  }),
  admin('/library'),
  admin('/content'),
  admin('/website'),
  admin('/legal'),
  admin('/maintenance'),
  admin('/maintenance', { anchor: 'start', anchorIn: 'components/admin/maintenance-panel.tsx' }),
  admin('/defaults'),
  admin('/defaults', {
    anchor: 'presets',
    anchorIn: 'components/admin/defaults/presets-section.tsx',
    also: [PERMISSION.UsersLimits]
  }),
  admin('/plans'),
  admin('/billing'),
  admin('/buying'),
  admin('/test-payments'),
  admin('/promo-codes'),
  admin('/notices'),
  admin('/notices', { anchor: 'write', anchorIn: 'components/admin/notice-panel.tsx' }),
  admin('/emails'),
  admin('/analytics'),
  admin('/audit'),
  admin('/alarm-chat'),
  admin('/support'),
  admin('/support', { anchor: 'cleanup', anchorIn: 'components/admin/support/support-cleanup-card.tsx' }),
  ...ALARM_SUBJECTS.map((subject) =>
    admin('/alarm-chat', { anchor: `subject-${subject}`, anchorIn: 'components/admin/alarm-chat-panel.tsx' })
  )
]

/** The cabinet's entries: its pages, and the places of a bot, which ask what the user is to the bot, their plan and the service's switches. */
export const CABINET_ENTRIES: readonly CabinetEntry[] = [
  cabinet(''),
  cabinet('/bots'),
  cabinet('/bots', { anchor: 'new-bot', anchorIn: 'components/bots/idea/idea-allowance-note.tsx' }),
  cabinet('/keys'),
  cabinet('/reports'),
  cabinet('/reports/new'),
  cabinet('/settings'),
  cabinet('/settings', { anchor: 'profile', anchorIn: 'components/settings/profile-card.tsx' }),
  cabinet('/settings', { anchor: 'preferences', anchorIn: 'components/settings/preferences-card.tsx' }),
  cabinet('/settings', { anchor: 'telegram', anchorIn: 'components/settings/telegram-card.tsx' }),
  cabinet('/settings', { anchor: 'your-data', anchorIn: 'components/settings/data-card.tsx' }),
  cabinet('/settings/security'),
  cabinet('/settings/security', { anchor: 'password', anchorIn: 'components/security/password-card.tsx' }),
  cabinet('/settings/security', { anchor: 'authenticator', anchorIn: 'components/security/authenticator-card.tsx' }),
  cabinet('/settings/security', { anchor: 'sessions', anchorIn: 'components/security/sessions-card.tsx' }),
  cabinet('/settings/notifications'),
  cabinet('/settings/billing'),
  cabinet('/settings/plan-choice'),
  cabinet('/bots-library', { elsewhere: '/bots-library', opened: CONTENT_KEY.BotsLibrary }),
  ofBot('', { role: Viewer }),
  ofBot('', { anchor: 'test', anchorIn: 'components/bots/test/test-card.tsx', role: Owner }),
  ofBot('', { anchor: 'controls', anchorIn: 'components/bots/bot-controls.tsx', role: Editor }),
  ofBot('', { anchor: 'share', anchorIn: 'components/bots/sharing/share-card.tsx', role: Owner, plan: 'guestsPerBot' }),
  ofBot('', { anchor: 'delete', anchorIn: 'components/bots/delete-card.tsx', role: Owner }),
  ofBot('/channels', { role: Manager }),
  ofBot('/channels', {
    anchor: 'connect-channel',
    anchorIn: 'components/bots/channels/connect-channel-card.tsx',
    role: Manager
  }),
  ofBot('/channels', { anchor: 'digest', anchorIn: 'components/bots/channels/digest-card.tsx', role: Manager }),
  ofBot('/search', { role: Viewer }),
  ofBot('/search', { anchor: 'topics', anchorIn: 'components/bots/criteria/topics-card.tsx', role: Viewer }),
  ofBot('/search', { anchor: 'exclusions', anchorIn: 'components/bots/criteria/exclusions-card.tsx', role: Viewer }),
  ofBot('/sources', { role: Viewer }),
  ofBot('/sources', { anchor: 'chosen-sources', anchorIn: 'components/bots/sources/chosen-card.tsx', role: Viewer }),
  ofBot('/sources', {
    anchor: 'add-by-itself',
    anchorIn: 'components/bots/sources/add-by-itself-card.tsx',
    role: Viewer
  }),
  ofBot('/items', { role: Viewer }),
  ofBot('/post', { role: Viewer }),
  ofBot('/post', { anchor: 'look', anchorIn: 'components/bots/post/look-card.tsx', role: Viewer }),
  ofBot('/schedule', { role: Viewer }),
  ofBot('/schedule', { anchor: 'times', anchorIn: 'components/bots/schedule/schedule-form.tsx', role: Viewer }),
  ofBot('/schedule', { anchor: 'retention', anchorIn: 'components/bots/schedule/schedule-form.tsx', role: Viewer }),
  ofBot('/library', { role: Viewer }),
  ofBot('/library', {
    anchor: 'public-profile',
    anchorIn: 'components/bots/library/public-profile-card.tsx',
    role: Manager
  }),
  ofBot('/library', {
    anchor: 'public-channels',
    anchorIn: 'components/bots/library/public-channels-card.tsx',
    role: Manager
  }),
  ofBot('/keys', { role: Manager }),
  ofBot('/runs', { role: Viewer }),
  ofBot('/versions', { role: Viewer, history: true }),
  ofBot('/draft', { role: Editor })
]

/** Every entry, for the tests of wholeness. */
export const ALL_ENTRIES: readonly FinderEntry[] = [...ADMIN_ENTRIES, ...CABINET_ENTRIES]
