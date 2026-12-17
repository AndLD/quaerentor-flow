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
  BotsView: 'bots.view',
  BotsManage: 'bots.manage',
  RunsView: 'runs.view',
  RunsManage: 'runs.manage',
  PostsView: 'posts.view',
  PostsTakedown: 'posts.takedown',
  PostsResend: 'posts.resend',
  LibraryManage: 'library.manage',
  LibraryReview: 'library.review',
  OutletsManage: 'outlets.manage',
  RequestsView: 'requests.view',
  RequestsBlock: 'requests.block',
  DefaultsManage: 'defaults.manage',
  PlansManage: 'plans.manage',
  QueuesManage: 'queues.manage',
  RunnersManage: 'runners.manage',
  MaintenanceManage: 'maintenance.manage',
  ContentManage: 'content.manage',
  LegalManage: 'legal.manage',
  NoticesSend: 'notices.send',
  EmailsView: 'emails.view',
  AnalyticsView: 'analytics.view',
  AuditView: 'audit.view',
  RolesManage: 'roles.manage',
  AdminsManage: 'admins.manage',
  PromoManage: 'promo.manage',
  SupportView: 'support.view',
  SupportManage: 'support.manage',
  ReferralsManage: 'referrals.manage'
} as const

export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION]

/** Every permission of the catalog, in its order. */
export const PERMISSIONS: readonly Permission[] = Object.values(PERMISSION)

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
