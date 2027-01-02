import { PERMISSION, type Permission } from '@quaerentor/contracts'
import {
  ActivityIcon,
  BellRingIcon,
  BotIcon,
  CreditCardIcon,
  TagsIcon,
  LibraryBigIcon,
  ChartColumnIcon,
  EyeIcon,
  FlaskConicalIcon,
  GlobeIcon,
  GavelIcon,
  WrenchIcon,
  HistoryIcon,
  MailIcon,
  MegaphoneIcon,
  KeyRoundIcon,
  LifeBuoyIcon,
  LibraryIcon,
  LayoutDashboardIcon,
  ListTodoIcon,
  type LucideIcon,
  NewspaperIcon,
  PencilLineIcon,
  ReceiptTextIcon,
  RadioTowerIcon,
  SlidersHorizontalIcon,
  TicketPercentIcon,
  SearchIcon,
  ServerIcon,
  UserCogIcon,
  UsersRoundIcon,
  UserXIcon,
  UserPlusIcon,
  UsersIcon
} from 'lucide-react'

/** The named groups of the admin menu, each the key of its label; the pages of one group stand together in the list. */
export const ADMIN_GROUP = {
  Users: 'users',
  Bots: 'bots',
  Search: 'search',
  Service: 'service',
  /** The pages of the website's content, a group inside "The service". */
  Website: 'website'
} as const
export type AdminGroup = (typeof ADMIN_GROUP)[keyof typeof ADMIN_GROUP]

/** The group that holds another group: a group with none is of the root level, which folds. */
export const ADMIN_GROUP_PARENT: Readonly<Partial<Record<AdminGroup, AdminGroup>>> = {
  [ADMIN_GROUP.Website]: ADMIN_GROUP.Service
}

/** A page of the admin area: its path after `/admin`, the key of its label, its group in the menu (none: it stands above the groups), the permissions of which any one opens it (none: every admin) and its icon. */
export interface AdminPage {
  readonly path: string
  readonly label: string
  readonly group: AdminGroup | null
  readonly permissions: readonly Permission[]
  /** Decoration before the label: a screen reader reads the label alone. */
  readonly icon: LucideIcon
}

/** The pages of the admin area, in the order of its sidebar: a page is shown to, and opened by, an admin who holds a permission of it only. */
export const ADMIN_PAGES: readonly AdminPage[] = [
  { path: '', label: 'overview', group: null, permissions: [], icon: LayoutDashboardIcon },
  { path: '/dashboard', label: 'dashboard', group: null, permissions: [PERMISSION.DashboardView], icon: ActivityIcon },
  {
    path: '/roles',
    label: 'roles',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.RolesManage, PERMISSION.AdminsManage],
    icon: KeyRoundIcon
  },
  {
    path: '/admins',
    label: 'admins',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.AdminsManage],
    icon: UserCogIcon
  },
  { path: '/users', label: 'users', group: ADMIN_GROUP.Users, permissions: [PERMISSION.UsersView], icon: UsersIcon },
  {
    path: '/billing',
    label: 'billing',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.BillingView],
    icon: ReceiptTextIcon
  },
  {
    path: '/readers',
    label: 'readers',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.ReadersView, PERMISSION.ReadersManage],
    icon: UsersRoundIcon
  },
  {
    path: '/support',
    label: 'support',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.SupportView, PERMISSION.SupportManage],
    icon: LifeBuoyIcon
  },
  {
    path: '/deletions',
    label: 'deletions',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.UsersDeletion],
    icon: UserXIcon
  },
  {
    path: '/signup',
    label: 'signup',
    group: ADMIN_GROUP.Users,
    permissions: [PERMISSION.SignupManage, PERMISSION.WaitlistApprove],
    icon: UserPlusIcon
  },
  { path: '/bots', label: 'bots', group: ADMIN_GROUP.Bots, permissions: [PERMISSION.BotsView], icon: BotIcon },
  {
    path: '/bots-library',
    label: 'botsLibrary',
    group: ADMIN_GROUP.Bots,
    permissions: [PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage],
    icon: LibraryBigIcon
  },
  { path: '/posts', label: 'posts', group: ADMIN_GROUP.Bots, permissions: [PERMISSION.PostsView], icon: NewspaperIcon },
  {
    path: '/queues',
    label: 'queues',
    group: ADMIN_GROUP.Bots,
    permissions: [PERMISSION.QueuesManage],
    icon: ListTodoIcon
  },
  {
    path: '/runners',
    label: 'runners',
    group: ADMIN_GROUP.Bots,
    permissions: [PERMISSION.RunnersManage],
    icon: ServerIcon
  },
  {
    path: '/data-requests',
    label: 'dataRequests',
    group: ADMIN_GROUP.Search,
    permissions: [PERMISSION.RequestsView, PERMISSION.RequestsBlock],
    icon: GlobeIcon
  },
  {
    path: '/outside-sources',
    label: 'outsideSources',
    group: ADMIN_GROUP.Search,
    permissions: [PERMISSION.OutsideManage],
    icon: RadioTowerIcon
  },
  {
    path: '/search',
    label: 'search',
    group: ADMIN_GROUP.Search,
    permissions: [PERMISSION.LibraryManage, PERMISSION.OutletsManage],
    icon: SearchIcon
  },
  {
    path: '/library',
    label: 'library',
    group: ADMIN_GROUP.Search,
    permissions: [PERMISSION.LibraryManage, PERMISSION.LibraryReview],
    icon: LibraryIcon
  },
  {
    path: '/content',
    label: 'visibility',
    group: ADMIN_GROUP.Website,
    permissions: [PERMISSION.ContentVisibility, PERMISSION.ContentPreview],
    icon: EyeIcon
  },
  {
    path: '/website',
    label: 'website',
    group: ADMIN_GROUP.Website,
    permissions: [PERMISSION.ContentManage],
    icon: PencilLineIcon
  },
  {
    path: '/legal',
    label: 'legal',
    group: ADMIN_GROUP.Website,
    permissions: [PERMISSION.LegalManage],
    icon: GavelIcon
  },
  {
    path: '/maintenance',
    label: 'maintenance',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.MaintenanceManage],
    icon: WrenchIcon
  },
  {
    path: '/alarm-chat',
    label: 'alarmChat',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.AlarmsManage],
    icon: BellRingIcon
  },
  {
    path: '/defaults',
    label: 'defaults',
    group: ADMIN_GROUP.Service,
    // The presets of limits are made here, and they are `users.limits` (I-241)
    permissions: [PERMISSION.DefaultsManage, PERMISSION.UsersLimits],
    icon: SlidersHorizontalIcon
  },
  {
    path: '/plans',
    label: 'plans',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.PlansManage],
    icon: TagsIcon
  },
  {
    path: '/buying',
    label: 'buying',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.BuyingManage],
    icon: CreditCardIcon
  },
  {
    path: '/test-payments',
    label: 'testPayments',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.BillingTest],
    icon: FlaskConicalIcon
  },
  {
    path: '/promo-codes',
    label: 'promoCodes',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.PromosManage],
    icon: TicketPercentIcon
  },
  {
    path: '/notices',
    label: 'notices',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.NoticesSend],
    icon: MegaphoneIcon
  },
  {
    path: '/emails',
    label: 'emails',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.EmailsView, PERMISSION.EmailsManage],
    icon: MailIcon
  },
  {
    path: '/analytics',
    label: 'analytics',
    group: ADMIN_GROUP.Service,
    permissions: [PERMISSION.AnalyticsView],
    icon: ChartColumnIcon
  },
  { path: '/audit', label: 'audit', group: ADMIN_GROUP.Service, permissions: [PERMISSION.AuditView], icon: HistoryIcon }
]

/** Whether an admin who holds these permissions may open a page. */
export const isOpenTo = (page: AdminPage, held: readonly Permission[]): boolean =>
  page.permissions.length === 0 || page.permissions.some((permission) => held.includes(permission))

/** The page at a path after `/admin`; every path that a page names is in the list. */
export const adminPageAt = (path: string): AdminPage => {
  const page = ADMIN_PAGES.find((known) => known.path === path)
  if (page === undefined) throw new Error(`No page of the admin area at ${path}`)
  return page
}
