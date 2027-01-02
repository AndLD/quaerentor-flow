import { PERMISSION, type Permission } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, type NotificationKind } from '@quaerentor/kernel'

const DEFAULT_PERMISSION: Permission = PERMISSION.DashboardView

/** The permission that makes an admin's event an admin's business; the dashboard's for every one not named. */
const PERMISSION_OF: Partial<Record<NotificationKind, Permission>> = {
  [NOTIFICATION_KIND.UserJoined]: PERMISSION.UsersView,
  [NOTIFICATION_KIND.WaitlistJoined]: PERMISSION.WaitlistApprove,
  [NOTIFICATION_KIND.UserCapReached]: PERMISSION.SignupManage,
  [NOTIFICATION_KIND.RunsFailingInARow]: PERMISSION.RunsView,
  [NOTIFICATION_KIND.SourceFailing]: PERMISSION.LibraryManage,
  [NOTIFICATION_KIND.JobsPilingUp]: PERMISSION.QueuesManage,
  [NOTIFICATION_KIND.DataRequestBlocked]: PERMISSION.RequestsView,
  [NOTIFICATION_KIND.RolesChanged]: PERMISSION.RolesManage,
  [NOTIFICATION_KIND.SubscriptionsRepaired]: PERMISSION.BuyingManage,
  [NOTIFICATION_KIND.FailedSignIns]: PERMISSION.UsersSecurity,
  [NOTIFICATION_KIND.EmailBouncesRising]: PERMISSION.EmailsView,
  [NOTIFICATION_KIND.EmailsCountHigh]: PERMISSION.EmailsView,
  [NOTIFICATION_KIND.RunnerDown]: PERMISSION.RunnersManage,
  [NOTIFICATION_KIND.BotUnreadable]: PERMISSION.BotsView,
  [NOTIFICATION_KIND.BotAwaitsLibraryReview]: PERMISSION.BotsLibraryManage,
  [NOTIFICATION_KIND.PlacedBotChanged]: PERMISSION.BotsLibraryManage,
  [NOTIFICATION_KIND.Incident]: PERMISSION.SupportView,
  [NOTIFICATION_KIND.ReportCreated]: PERMISSION.SupportView
}

export const permissionFor = (kind: NotificationKind): Permission => PERMISSION_OF[kind] ?? DEFAULT_PERMISSION
