import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Put } from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type EmailCount,
  EMAILS_CONFIRM_ABOVE,
  type EmailKinds,
  type EmailSending,
  type EmailSettings,
  type EmailSwitch,
  emailSwitchGroupSchema,
  PERMISSION,
  type SetEmailSettings,
  type SetEmailSwitch,
  setEmailSettingsSchema,
  setEmailSwitchSchema
} from '@quaerentor/contracts'
import type { EmailSender } from '@quaerentor/kernel'
import { Audited, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { EMAIL_COUNTS, type EmailCounts } from '../application/email-counts.js'
import { EMAIL_SENDER } from '../application/email-settings.js'
import { EMAIL_SWITCHES, type EmailSwitches } from '../application/email-switches.js'
import { NOTICES, type Notices } from '../application/notices.js'

/** The group of the path, or 404 for a name that has no switch. */
function groupOf(value: string): EmailSwitch['group'] {
  const group = emailSwitchGroupSchema.safeParse(value)
  if (!group.success) throw new NotFoundException('No such group of emails has a switch')
  return group.data
}

/**
 * The emails beyond the log (I-253): the count of the month for `emails.view`; the kinds, the switches and the settings of the count for `emails.manage`,
 * each change a line of the audit log; and what the box "Also by email" of a sending to every user shows, for the admins of the three forms.
 */
@Controller('admin/emails')
export class EmailAdminController {
  constructor(
    @Inject(EMAIL_COUNTS) private readonly counts: EmailCounts,
    @Inject(EMAIL_SWITCHES) private readonly switches: EmailSwitches,
    @Inject(NOTICES) private readonly notices: Notices,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender
  ) {}

  @Get('count')
  @Requires(PERMISSION.EmailsView)
  @Header('Cache-Control', 'no-store')
  count(): Answer<EmailCount> {
    return this.counts.report(this.sender.delivers)
  }

  @Get('kinds')
  @Requires(PERMISSION.EmailsManage)
  @Header('Cache-Control', 'no-store')
  kinds(): Answer<EmailKinds> {
    return this.switches.kinds(this.sender.delivers)
  }

  @Put('switches/:group')
  @Requires(PERMISSION.EmailsManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.EmailSwitchSet, ({ params, body }) => ({
    type: AUDIT_TARGET.EmailSwitch,
    id: params['group'] ?? null,
    change: body as SetEmailSwitch
  }))
  setSwitch(
    @Param('group') group: string,
    @Body(new ZodValidationPipe(setEmailSwitchSchema)) { enabled }: SetEmailSwitch
  ): Answer<EmailSwitch> {
    return this.switches.set(groupOf(group), enabled)
  }

  @Put('settings')
  @Requires(PERMISSION.EmailsManage)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.EmailSettingsSet, ({ body }) => ({
    type: AUDIT_TARGET.EmailSettings,
    id: null,
    change: body as SetEmailSettings
  }))
  setSettings(@Body(new ZodValidationPipe(setEmailSettingsSchema)) change: SetEmailSettings): Answer<EmailSettings> {
    return this.switches.setSettings(change)
  }

  @Get('sending')
  @Requires(PERMISSION.NoticesSend, PERMISSION.MaintenanceManage, PERMISSION.LegalManage)
  @Header('Cache-Control', 'no-store')
  sending(): Promise<EmailSending> {
    return Promise.all([this.switches.isGroupOn('everyone'), this.notices.reach(), this.counts.monthTotal()]).then(
      ([alsoByEmail, reach, sentThisMonth]) => ({
        alsoByEmail,
        reach,
        sentThisMonth,
        provider: this.counts.provider,
        confirmAbove: EMAILS_CONFIRM_ABOVE,
        emailsSent: this.sender.delivers
      })
    )
  }
}
