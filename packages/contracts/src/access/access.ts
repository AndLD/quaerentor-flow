import { z } from 'zod'
import { emailSchema } from '../accounts/fields.js'

// The access of the admins (record 0005, task 13.1): a static catalog of permissions, roles made of it at run time, and who holds which.

/** The catalog of permissions of the product's administration, one name each; a later release adds its own by a migration (record 0005). */
export const PERMISSION = {
  DashboardView: 'dashboard.view',
  UsersView: 'users.view',
  UsersManage: 'users.manage',
  UsersSecurity: 'users.security',
  UsersLimits: 'users.limits',
  UsersDeletion: 'users.deletion',
  SignupManage: 'signup.manage',
  WaitlistApprove: 'waitlist.approve',
  ReadersView: 'readers.view',
  ReadersManage: 'readers.manage',
  BotsView: 'bots.view',
  BotsManage: 'bots.manage',
  RunsView: 'runs.view',
  RunsManage: 'runs.manage',
  PostsView: 'posts.view',
  PostsTakedown: 'posts.takedown',
  PostsResend: 'posts.resend',
  LibraryManage: 'library.manage',
  LibraryReview: 'library.review',
  BotsLibraryView: 'bots_library.view',
  BotsLibraryManage: 'bots_library.manage',
  OutletsManage: 'outlets.manage',
  RequestsView: 'requests.view',
  RequestsBlock: 'requests.block',
  OutsideManage: 'outside.manage',
  /** Adds, checks, pauses and takes away the fetching servers and says what each reads: a false one could give false news to every bot, so no role but the super-admin's has it at first (task 28.10). */
  FetchersManage: 'fetchers.manage',
  DefaultsManage: 'defaults.manage',
  PlansManage: 'plans.manage',
  /** Sets the switch of buying: closed, open for a tag, or open to everyone; the super-admin role alone holds it at first (task 17.3). */
  BuyingManage: 'buying.manage',
  /** Makes, changes and switches off promo codes; the super-admin role alone holds it at first (task 17.5). */
  PromosManage: 'promos.manage',
  /**
   * Buys, changes and ends plans on the page of test payments, in the gateway's test store with no real money, whatever the switch of buying says;
   * a test plan holds for the admin's own account alone. The super-admin role alone holds it at first (task 17.15).
   */
  BillingTest: 'billing.test',
  /** Reads the subscriptions and the payments of the users, with no card and no secret; the super-admin role alone holds it at first (task 17.8). */
  BillingView: 'billing.view',
  QueuesManage: 'queues.manage',
  RunnersManage: 'runners.manage',
  MaintenanceManage: 'maintenance.manage',
  /** Switches each kind of message of the alarm chat on and off; the super-admin role alone holds it at first (I-245). */
  AlarmsManage: 'alarms.manage',
  ContentManage: 'content.manage',
  ContentVisibility: 'content.visibility',
  ContentPreview: 'content.preview',
  LegalManage: 'legal.manage',
  NoticesSend: 'notices.send',
  EmailsView: 'emails.view',
  /** Switches the emails to every user and to one person on and off, and sets the price and the warning of the month's count; the super-admin role alone holds it at first (I-253). */
  EmailsManage: 'emails.manage',
  AnalyticsView: 'analytics.view',
  AuditView: 'audit.view',
  RolesManage: 'roles.manage',
  AdminsManage: 'admins.manage',
  PromoManage: 'promo.manage',
  /** Reads the users' reports with their pictures, and the incidents, on the admins' board of support (record 0010, task 18.4). */
  SupportView: 'support.view',
  /** Answers a report and changes its status and the admin who handles it; changes an incident's severity and the clean-up of the incidents. */
  SupportManage: 'support.manage',
  ReferralsManage: 'referrals.manage'
} as const

export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION]

/** Every permission of the catalog, in its order. */
export const PERMISSIONS: readonly Permission[] = Object.values(PERMISSION)

/** The sections the permissions are grouped by in the form of a role, in the order the form shows them. */
export const PERMISSION_SECTION = {
  Monitoring: 'monitoring',
  Users: 'users',
  Bots: 'bots',
  Sources: 'sources',
  Communication: 'communication',
  Growth: 'growth',
  Service: 'service',
  Access: 'access'
} as const

export type PermissionSection = (typeof PERMISSION_SECTION)[keyof typeof PERMISSION_SECTION]

/**
 * The section of every permission: one each, and a permission without one does not compile. A section is a way to read and to tick the
 * permissions only: a role stores its permissions, so one added to a section later is given to no existing role.
 */
export const SECTION_OF_PERMISSION: Readonly<Record<Permission, PermissionSection>> = {
  [PERMISSION.DashboardView]: PERMISSION_SECTION.Monitoring,
  [PERMISSION.AnalyticsView]: PERMISSION_SECTION.Monitoring,
  [PERMISSION.AuditView]: PERMISSION_SECTION.Monitoring,
  [PERMISSION.UsersView]: PERMISSION_SECTION.Users,
  [PERMISSION.UsersManage]: PERMISSION_SECTION.Users,
  [PERMISSION.UsersSecurity]: PERMISSION_SECTION.Users,
  [PERMISSION.UsersLimits]: PERMISSION_SECTION.Users,
  [PERMISSION.UsersDeletion]: PERMISSION_SECTION.Users,
  [PERMISSION.SignupManage]: PERMISSION_SECTION.Users,
  [PERMISSION.WaitlistApprove]: PERMISSION_SECTION.Users,
  [PERMISSION.ReadersView]: PERMISSION_SECTION.Users,
  [PERMISSION.ReadersManage]: PERMISSION_SECTION.Users,
  [PERMISSION.BotsView]: PERMISSION_SECTION.Bots,
  [PERMISSION.BotsManage]: PERMISSION_SECTION.Bots,
  [PERMISSION.RunsView]: PERMISSION_SECTION.Bots,
  [PERMISSION.RunsManage]: PERMISSION_SECTION.Bots,
  [PERMISSION.PostsView]: PERMISSION_SECTION.Bots,
  [PERMISSION.PostsTakedown]: PERMISSION_SECTION.Bots,
  [PERMISSION.PostsResend]: PERMISSION_SECTION.Bots,
  [PERMISSION.LibraryManage]: PERMISSION_SECTION.Sources,
  [PERMISSION.LibraryReview]: PERMISSION_SECTION.Sources,
  [PERMISSION.BotsLibraryView]: PERMISSION_SECTION.Bots,
  [PERMISSION.BotsLibraryManage]: PERMISSION_SECTION.Bots,
  [PERMISSION.OutletsManage]: PERMISSION_SECTION.Sources,
  [PERMISSION.RequestsView]: PERMISSION_SECTION.Sources,
  [PERMISSION.RequestsBlock]: PERMISSION_SECTION.Sources,
  [PERMISSION.OutsideManage]: PERMISSION_SECTION.Sources,
  [PERMISSION.FetchersManage]: PERMISSION_SECTION.Sources,
  [PERMISSION.ContentManage]: PERMISSION_SECTION.Communication,
  [PERMISSION.ContentVisibility]: PERMISSION_SECTION.Communication,
  [PERMISSION.ContentPreview]: PERMISSION_SECTION.Communication,
  [PERMISSION.LegalManage]: PERMISSION_SECTION.Communication,
  [PERMISSION.NoticesSend]: PERMISSION_SECTION.Communication,
  [PERMISSION.EmailsView]: PERMISSION_SECTION.Communication,
  [PERMISSION.EmailsManage]: PERMISSION_SECTION.Communication,
  [PERMISSION.SupportView]: PERMISSION_SECTION.Communication,
  [PERMISSION.SupportManage]: PERMISSION_SECTION.Communication,
  [PERMISSION.PromoManage]: PERMISSION_SECTION.Growth,
  [PERMISSION.ReferralsManage]: PERMISSION_SECTION.Growth,
  [PERMISSION.DefaultsManage]: PERMISSION_SECTION.Service,
  [PERMISSION.PlansManage]: PERMISSION_SECTION.Service,
  [PERMISSION.BuyingManage]: PERMISSION_SECTION.Service,
  [PERMISSION.PromosManage]: PERMISSION_SECTION.Service,
  [PERMISSION.BillingTest]: PERMISSION_SECTION.Service,
  [PERMISSION.BillingView]: PERMISSION_SECTION.Service,
  [PERMISSION.QueuesManage]: PERMISSION_SECTION.Service,
  [PERMISSION.RunnersManage]: PERMISSION_SECTION.Service,
  [PERMISSION.MaintenanceManage]: PERMISSION_SECTION.Service,
  [PERMISSION.AlarmsManage]: PERMISSION_SECTION.Service,
  [PERMISSION.RolesManage]: PERMISSION_SECTION.Access,
  [PERMISSION.AdminsManage]: PERMISSION_SECTION.Access
}

/** Every section with its permissions, in the order of the catalog. */
export const PERMISSION_SECTIONS: readonly {
  readonly section: PermissionSection
  readonly permissions: readonly Permission[]
}[] = Object.values(PERMISSION_SECTION).map((section) => ({
  section,
  permissions: PERMISSIONS.filter((permission) => SECTION_OF_PERMISSION[permission] === section)
}))

/** The longest name of a role. */
export const LONGEST_ROLE_NAME = 60

export const permissionSchema = z.enum(PERMISSION)

/** A role as the admins write it: its name and its permissions, each named once. */
export const roleInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(LONGEST_ROLE_NAME),
  permissions: z
    .array(permissionSchema)
    .max(PERMISSIONS.length)
    .refine((names) => new Set(names).size === names.length, { error: 'A permission is named twice' })
})

/** A role, as the admin area shows it. */
export const roleSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  permissions: z.array(permissionSchema),
  /** The super-admin role: every permission, never changed or deleted. */
  builtIn: z.boolean(),
  /** How many users hold it. */
  holders: z.number().int().nonnegative()
})

export const roleListSchema = z.object({ roles: z.array(roleSchema) })

/** The catalog, for the page of a role. */
export const permissionCatalogSchema = z.object({ permissions: z.array(permissionSchema) })

/** A role named by a user who holds it. */
export const heldRoleSchema = z.object({ id: z.uuid(), name: z.string() })

/** What the signed-in user may do in the admin area: their roles and every permission any of them gives. */
export const ownAccessSchema = z.object({
  roles: z.array(heldRoleSchema),
  permissions: z.array(permissionSchema),
  /** Whether the session of the request passed the authenticator app's challenge: without it the admin area is closed (record 0005). */
  secondFactor: z.boolean()
})

/** A user and the roles they hold, on the admins' page. */
export const adminSchema = z.object({
  id: z.uuid(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  /** Whether the user has an authenticator app, as the service last saw it; an admin without one cannot open the admin area. */
  authenticator: z.boolean(),
  roles: z.array(heldRoleSchema)
})

export const adminListSchema = z.object({ admins: z.array(adminSchema) })

/** The user the admins' page looks for, by the email they signed up with. */
export const findAdminSchema = z.strictObject({ email: emailSchema })

export type RoleInput = z.infer<typeof roleInputSchema>
export type Role = z.infer<typeof roleSchema>
export type RoleList = z.infer<typeof roleListSchema>
export type PermissionCatalog = z.infer<typeof permissionCatalogSchema>
export type HeldRole = z.infer<typeof heldRoleSchema>
export type OwnAccess = z.infer<typeof ownAccessSchema>
export type Admin = z.infer<typeof adminSchema>
export type AdminList = z.infer<typeof adminListSchema>
export type FindAdmin = z.infer<typeof findAdminSchema>
