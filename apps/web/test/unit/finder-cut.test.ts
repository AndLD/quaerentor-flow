import { ALARM_SUBJECT, BOT_STANDING, CONTENT_KEY, type Limits, PERMISSION } from '@quaerentor/contracts'
import { ADMIN_PAGES } from '../../src/lib/admin/pages'
import { ADMIN_ENTRIES, CABINET_ENTRIES, entryKey } from '../../src/lib/finder/catalog'
import {
  adminAnswer,
  adminCut,
  type BotOfUser,
  type CabinetContext,
  cabinetAnswer,
  cabinetCut,
  type FinderMessages
} from '../../src/lib/finder/cut'
import { messages } from '../../src/i18n/messages'

const LIMITS: Limits = {
  bots: 3,
  topicsPerBot: 5,
  runsPer24Hours: 4,
  fixedItemsPerBot: 5,
  retentionDays: 30,
  dataRequestTestsPerDay: 5,
  sentenceLength: 200,
  guestsPerBot: 2
}

const ALARM_SUBJECT_KEYS = Object.values(ALARM_SUBJECT)
const own: BotOfUser = { id: 'own', name: 'Mine', access: BOT_STANDING.Owner }
const cabinet = (rest: Partial<CabinetContext> = {}): CabinetContext => ({
  bots: [own],
  limits: LIMITS,
  opened: new Set([CONTENT_KEY.BotsLibrary]),
  historyOpen: true,
  ...rest
})
const keysOf = (open: ReturnType<typeof cabinetCut>): string[] => open.map(({ entry }) => entryKey(entry))

describe('the cut of the admin area’s list (I-246)', () => {
  it('gives an admin the entries of their permissions and nothing else', () => {
    expect(adminCut([]).map(entryKey)).toEqual(['admin'])
    expect(adminCut([PERMISSION.UsersView]).map(entryKey)).toEqual(['admin', 'admin-users'])
    // Either permission of a page opens it, and both open the cards of the page that ask for none of their own
    expect(adminCut([PERMISSION.RolesManage]).map(entryKey)).toEqual(['admin', 'admin-roles'])
    expect(adminCut([PERMISSION.AdminsManage]).map(entryKey)).toEqual(['admin', 'admin-roles', 'admin-admins'])
  })

  it('offers the alarm chat and its seven cards to whoever holds alarms.manage, and to no one else (I-245)', () => {
    const alarmKeys = ALARM_SUBJECT_KEYS.map((subject) => `admin-alarm-chat-subject-${subject}`)
    expect(adminCut([PERMISSION.AlarmsManage]).map(entryKey)).toEqual(['admin', 'admin-alarm-chat', ...alarmKeys])
    const others = Object.values(PERMISSION).filter((permission) => permission !== PERMISSION.AlarmsManage)
    expect(
      adminCut(others)
        .map(entryKey)
        .filter((key) => key.startsWith('admin-alarm-chat'))
    ).toEqual([])
  })

  it('holds a card that asks for more to the permission of its own, not the page’s', () => {
    expect(adminCut([PERMISSION.SignupManage]).map(entryKey)).toEqual([
      'admin',
      'admin-signup',
      'admin-signup-switches',
      'admin-signup-admit-next'
    ])
    expect(adminCut([PERMISSION.WaitlistApprove]).map(entryKey)).toEqual([
      'admin',
      'admin-signup',
      'admin-signup-admit-next'
    ])
    // The cards that the page shows to one of its permissions only (a review found them offered to the other)
    expect(adminCut([PERMISSION.DefaultsManage]).map(entryKey)).not.toContain('admin-defaults-presets')
    expect(adminCut([PERMISSION.UsersLimits]).map(entryKey)).toContain('admin-defaults-presets')
    expect(adminCut([PERMISSION.RequestsBlock]).map(entryKey)).not.toContain('admin-data-requests-domains')
    expect(adminCut([PERMISSION.RequestsView]).map(entryKey)).toContain('admin-data-requests-domains')
    expect(adminCut([PERMISSION.OutsideManage]).map(entryKey)).toEqual(['admin', 'admin-outside-sources'])
    expect(adminCut([PERMISSION.OutsideManage, PERMISSION.FetchersManage]).map(entryKey)).toContain(
      'admin-outside-sources-fetching-servers'
    )
  })

  it('opens every entry to an admin who holds every permission', () => {
    const every = Object.values(PERMISSION)
    expect(adminCut(every)).toEqual(ADMIN_ENTRIES)
    expect(ADMIN_PAGES.length).toBeLessThan(ADMIN_ENTRIES.length)
  })

  it('writes the answer in the language of the page, with the path from the group of the menu, and names no page of the cabinet', () => {
    const answer = adminAnswer([PERMISSION.ContentManage, PERMISSION.UsersView], messages.en)
    expect(answer.bots).toEqual([])
    const website = answer.items.find(({ href }) => href === '/admin/website')
    expect(website).toMatchObject({ name: 'Website texts', trail: ['The service', 'Website content', 'Website texts'] })
    expect(answer.items.map(({ href }) => href)).toEqual(['/admin', '/admin/users', '/admin/website'])
    expect(JSON.stringify(answer)).not.toContain('/app')
    const german = adminAnswer([PERMISSION.UsersView], messages.de)
    expect(german.items[1]?.trail).toEqual(['Nutzer und Zugriff', 'Nutzer'])
  })

  it('fails loudly for an entry that has no text, which the test of wholeness would have caught', () => {
    const bare = {
      Finder: { bot: 'Bot', entries: {} },
      Admin: { groups: messages.en.Admin.groups }
    } as unknown as FinderMessages
    expect(() => adminAnswer([], bare)).toThrow('admin')
  })
})

describe('the cut of the cabinet’s list (I-246)', () => {
  it('opens the pages, and no place of a bot while the user has none', () => {
    const open = cabinetCut(cabinet({ bots: [] }))
    expect(open.every(({ entry }) => entry.bot !== true)).toBe(true)
    expect(keysOf(open)).toContain('cabinet-settings-security')
    expect(keysOf(open)).not.toContain('cabinet-bot-search')
  })

  it.each([
    [
      BOT_STANDING.Viewer,
      ['cabinet-bot-search', 'cabinet-bot-schedule', 'cabinet-bot-runs'],
      ['cabinet-bot-draft', 'cabinet-bot-channels', 'cabinet-bot-keys', 'cabinet-bot-share', 'cabinet-bot-delete']
    ],
    [
      BOT_STANDING.Editor,
      ['cabinet-bot-search', 'cabinet-bot-draft', 'cabinet-bot-controls'],
      [
        'cabinet-bot-channels',
        'cabinet-bot-keys',
        'cabinet-bot-share',
        'cabinet-bot-library-public-profile',
        'cabinet-bot-library-public-channels'
      ]
    ],
    [
      BOT_STANDING.Manager,
      [
        'cabinet-bot-channels',
        'cabinet-bot-keys',
        'cabinet-bot-library-public-profile',
        'cabinet-bot-library-public-channels'
      ],
      ['cabinet-bot-share', 'cabinet-bot-delete', 'cabinet-bot-test']
    ],
    [BOT_STANDING.Owner, ['cabinet-bot-channels', 'cabinet-bot-share', 'cabinet-bot-delete', 'cabinet-bot-test'], []]
  ] as const)('opens to a guest who is a %s only what their role may open', (access, opens, shuts) => {
    const keys = keysOf(cabinetCut(cabinet({ bots: [{ id: 'shared', name: 'Of another', access }] })))
    for (const key of opens) expect(keys).toContain(key)
    for (const key of shuts) expect(keys).not.toContain(key)
  })

  it('names the places of the bots where the role is enough', () => {
    const bots: BotOfUser[] = [
      { id: 'a', name: 'A', access: BOT_STANDING.Viewer },
      { id: 'b', name: 'B', access: BOT_STANDING.Owner },
      { id: 'c', name: 'C', access: BOT_STANDING.Manager }
    ]
    const open = cabinetCut(cabinet({ bots }))
    const places = (key: string): readonly number[] => open.find(({ entry }) => entryKey(entry) === key)?.bots ?? []
    expect(places('cabinet-bot-search')).toEqual([0, 1, 2])
    expect(places('cabinet-bot-channels')).toEqual([1, 2])
    expect(places('cabinet-bot-delete')).toEqual([1])
  })

  it('holds the plan and the switches of the service', () => {
    expect(keysOf(cabinetCut(cabinet()))).toContain('cabinet-bot-share')
    expect(keysOf(cabinetCut(cabinet({ limits: { ...LIMITS, guestsPerBot: 0 } })))).not.toContain('cabinet-bot-share')
    expect(keysOf(cabinetCut(cabinet()))).toContain('cabinet-bots-library')
    expect(keysOf(cabinetCut(cabinet({ opened: new Set() })))).not.toContain('cabinet-bots-library')
    expect(keysOf(cabinetCut(cabinet()))).toContain('cabinet-bot-versions')
    expect(keysOf(cabinetCut(cabinet({ historyOpen: false })))).not.toContain('cabinet-bot-versions')
  })

  it('names the user’s bots, links the library outside the cabinet, and writes the path of a card under its page', () => {
    const answer = cabinetAnswer(cabinet(), messages.en)
    expect(answer.bots).toEqual([{ id: 'own', name: 'Mine' }])
    expect(answer.items.find(({ href }) => href === '/bots-library')).toMatchObject({
      name: 'Bots library',
      trail: ['Bots library']
    })
    const topics = answer.items.find(({ href }) => href === '/app/bots/{bot}/search#topics')
    expect(topics).toMatchObject({ trail: ['Bot', 'Search', 'Topics'], bots: [0] })
    expect(answer.items.find(({ href }) => href === '/app/settings#profile')?.trail).toEqual(['Settings', 'Profile'])
    expect(JSON.stringify(answer)).not.toContain('/admin')
    expect(CABINET_ENTRIES.length).toBeGreaterThan(answer.items.length - 1)
  })
})
