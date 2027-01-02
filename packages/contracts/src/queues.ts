import { STAGE, type QueueDefinition } from '@quaerentor/kernel/terms'
import { serviceWatchQueue } from './admin/service-resources.js'
import { billingQueue } from './billing/subscriptions.js'
import { erasureQueue } from './accounts/erasure.js'
import { botIdeaQueue } from './bots/bot-idea.js'
import { libraryQueue } from './library/library.js'
import { adminWatchQueue, alarmQueue } from './notifications/alarms.js'
import { chatNoticeQueue } from './notifications/chat-notices.js'
import { botInvitationEmailQueue, emailQueue } from './notifications/emails.js'
import { notifyQueue } from './notifications/live.js'
import { maintenanceQueue, runsQueue, stageQueue } from './runs/run.js'
import { setupReminderQueue, testPostQueue, testWaitQueue } from './test-mode/test-mode.js'
import { supportQueue } from './support/incidents.js'

/** The queues of a runner group: the starts of its runs and each stage. */
const queuesOfGroup = (group: string): QueueDefinition<unknown>[] => [
  runsQueue(group),
  stageQueue(STAGE.Search, group),
  stageQueue(STAGE.Writing, group),
  stageQueue(STAGE.Publishing, group),
  testPostQueue(group)
]

/**
 * Every queue of the service, given the runner groups there are (I-99): the dashboard shows these, and a queue that is missing here is on no
 * page of the admins. A test holds it against the queues the contracts export.
 */
export const queuesOfService = (groups: readonly string[]): QueueDefinition<unknown>[] => [
  ...groups.flatMap(queuesOfGroup),
  maintenanceQueue,
  libraryQueue,
  erasureQueue,
  alarmQueue,
  adminWatchQueue,
  serviceWatchQueue,
  testWaitQueue,
  setupReminderQueue,
  botIdeaQueue,
  notifyQueue,
  emailQueue,
  botInvitationEmailQueue,
  chatNoticeQueue,
  billingQueue,
  supportQueue
]
