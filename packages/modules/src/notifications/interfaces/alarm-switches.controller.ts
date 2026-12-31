import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Put } from '@nestjs/common'
import {
  alarmKindSchema,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  setAlarmSwitchSchema,
  type AlarmSwitch,
  type AlarmSwitches as AlarmSwitchList,
  type AlarmSwitchesOff,
  type SetAlarmSwitch
} from '@quaerentor/contracts'
import { CurrentUser, type User } from '../../accounts/index.js'
import { Audited, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { ALARM_SWITCHES, type AlarmSwitches } from '../application/alarm-switches.js'

/**
 * The kinds that are off, for the senders outside the API (the server's scripts and the watch on GitHub), which ask it to know what to leave unsaid. It is
 * open to everyone and holds the names of the kinds that are off and nothing else: no admin, no time, no setting; and what it opens to a stranger is the
 * knowledge that a kind is off, which no message of the chat is made from. Never cached, so that a change holds at the next look.
 */
@Controller('alarm-switches')
export class AlarmSwitchesOffController {
  constructor(@Inject(ALARM_SWITCHES) private readonly switches: AlarmSwitches) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  off(): Promise<AlarmSwitchesOff> {
    return this.switches.off().then((off) => ({ off: [...off] }))
  }
}

/** The kind of the path, or 404 for a name that is not on the list. */
function kindOf(value: string): AlarmSwitch['kind'] {
  const kind = alarmKindSchema.safeParse(value)
  if (!kind.success) throw new NotFoundException('No kind of the alarm chat has that name')
  return kind.data
}

/** The switches of the alarm chat in the admin area (I-245): `alarms.manage` reads and sets them, and each change is a line of the audit log. */
@Controller('admin/alarm-switches')
@Requires(PERMISSION.AlarmsManage)
export class AdminAlarmSwitchesController {
  constructor(@Inject(ALARM_SWITCHES) private readonly switches: AlarmSwitches) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Answer<AlarmSwitchList> {
    return this.switches.list()
  }

  @Put(':kind')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.AlarmSwitchSet, ({ params, body }) => ({
    type: AUDIT_TARGET.AlarmSwitch,
    id: params['kind'] ?? null,
    change: body as SetAlarmSwitch
  }))
  set(
    @Param('kind') kind: string,
    @Body(new ZodValidationPipe(setAlarmSwitchSchema)) { enabled }: SetAlarmSwitch,
    @CurrentUser() admin: User
  ): Answer<AlarmSwitch> {
    return this.switches.set(kindOf(kind), enabled, admin.id)
  }
}
