import { PERMISSION, type Permission } from '@quaerentor/contracts'

/** A page of the admin area: its path after `/admin`, the key of its label, and the permissions of which any one opens it (none: every admin). */
export interface AdminPage {
  readonly path: string
  readonly label: string
  readonly permissions: readonly Permission[]
}

/** The pages of the admin area, in the order of its sidebar: a page is shown to, and opened by, an admin who holds a permission of it only. */
export const ADMIN_PAGES: readonly AdminPage[] = [
  { path: '', label: 'overview', permissions: [] },
  { path: '/roles', label: 'roles', permissions: [PERMISSION.RolesManage, PERMISSION.AdminsManage] },
  { path: '/admins', label: 'admins', permissions: [PERMISSION.AdminsManage] },
  { path: '/users', label: 'users', permissions: [PERMISSION.UsersView] },
  { path: '/signup', label: 'signup', permissions: [PERMISSION.SignupManage, PERMISSION.WaitlistApprove] },
  { path: '/bots', label: 'bots', permissions: [PERMISSION.BotsView] }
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
