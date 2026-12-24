import { PERMISSION, type Permission } from '@quaerentor/contracts'
import {
  ActivityIcon,
  BotIcon,
  ChartColumnIcon,
  EyeIcon,
  GlobeIcon,
  GavelIcon,
  WrenchIcon,
  HistoryIcon,
  MailIcon,
  MegaphoneIcon,
  KeyRoundIcon,
  LibraryIcon,
  LayoutDashboardIcon,
  ListTodoIcon,
  type LucideIcon,
  NewspaperIcon,
  PencilLineIcon,
  SlidersHorizontalIcon,
  SearchIcon,
  ServerIcon,
  UserCogIcon,
  UserXIcon,
  UserPlusIcon,
  UsersIcon
} from 'lucide-react'

/** A page of the admin area: its path after `/admin`, the key of its label, the permissions of which any one opens it (none: every admin) and its icon. */
export interface AdminPage {
  readonly path: string
  readonly label: string
  readonly permissions: readonly Permission[]
  /** Decoration before the label: a screen reader reads the label alone. */
  readonly icon: LucideIcon
}

/** The pages of the admin area, in the order of its sidebar: a page is shown to, and opened by, an admin who holds a permission of it only. */
export const ADMIN_PAGES: readonly AdminPage[] = [
  { path: '', label: 'overview', permissions: [], icon: LayoutDashboardIcon },
  { path: '/dashboard', label: 'dashboard', permissions: [PERMISSION.DashboardView], icon: ActivityIcon },
  {
    path: '/roles',
    label: 'roles',
    permissions: [PERMISSION.RolesManage, PERMISSION.AdminsManage],
    icon: KeyRoundIcon
  },
  { path: '/admins', label: 'admins', permissions: [PERMISSION.AdminsManage], icon: UserCogIcon },
  { path: '/users', label: 'users', permissions: [PERMISSION.UsersView], icon: UsersIcon },
  { path: '/deletions', label: 'deletions', permissions: [PERMISSION.UsersDeletion], icon: UserXIcon },
  {
    path: '/signup',
    label: 'signup',
    permissions: [PERMISSION.SignupManage, PERMISSION.WaitlistApprove],
    icon: UserPlusIcon
  },
  { path: '/bots', label: 'bots', permissions: [PERMISSION.BotsView], icon: BotIcon },
  { path: '/posts', label: 'posts', permissions: [PERMISSION.PostsView], icon: NewspaperIcon },
  { path: '/queues', label: 'queues', permissions: [PERMISSION.QueuesManage], icon: ListTodoIcon },
  { path: '/runners', label: 'runners', permissions: [PERMISSION.RunnersManage], icon: ServerIcon },
  {
    path: '/data-requests',
    label: 'dataRequests',
    permissions: [PERMISSION.RequestsView, PERMISSION.RequestsBlock],
    icon: GlobeIcon
  },
  {
    path: '/search',
    label: 'search',
    permissions: [PERMISSION.LibraryManage, PERMISSION.OutletsManage],
    icon: SearchIcon
  },
  {
    path: '/library',
    label: 'library',
    permissions: [PERMISSION.LibraryManage, PERMISSION.LibraryReview],
    icon: LibraryIcon
  },
  {
    path: '/content',
    label: 'content',
    permissions: [PERMISSION.ContentVisibility, PERMISSION.ContentPreview],
    icon: EyeIcon
  },
  { path: '/website', label: 'website', permissions: [PERMISSION.ContentManage], icon: PencilLineIcon },
  { path: '/maintenance', label: 'maintenance', permissions: [PERMISSION.MaintenanceManage], icon: WrenchIcon },
  { path: '/defaults', label: 'defaults', permissions: [PERMISSION.DefaultsManage], icon: SlidersHorizontalIcon },
  { path: '/legal', label: 'legal', permissions: [PERMISSION.LegalManage], icon: GavelIcon },
  { path: '/notices', label: 'notices', permissions: [PERMISSION.NoticesSend], icon: MegaphoneIcon },
  { path: '/emails', label: 'emails', permissions: [PERMISSION.EmailsView], icon: MailIcon },
  { path: '/analytics', label: 'analytics', permissions: [PERMISSION.AnalyticsView], icon: ChartColumnIcon },
  { path: '/audit', label: 'audit', permissions: [PERMISSION.AuditView], icon: HistoryIcon }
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
