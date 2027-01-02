import { API_ROUTES } from '../../src/routes.js'
import {
  ALARM_KIND_IDS,
  ALARM_KINDS_OFF_AT_FIRST,
  alarmKindIsOnAtFirst,
  alarmKindOf,
  alarmKindSchema,
  alarmSwitchesOffSchema,
  setAlarmSwitchSchema
} from '../../src/notifications/alarm-kinds.js'

describe('the kinds of the alarm chat', () => {
  it('are named by their list alone, and a name that is not on it is refused', () => {
    expect(alarmKindSchema.parse('runner_down')).toBe('runner_down')
    expect(() => alarmKindSchema.parse('runner.down')).toThrow('Invalid')
    expect(() => alarmKindSchema.parse('')).toThrow('Invalid')
    expect(ALARM_KIND_IDS.map((id) => alarmKindOf(id).id)).toEqual(ALARM_KIND_IDS)
    expect(() => alarmKindOf('nope' as never)).toThrow('No kind of alarm is named nope')
  })

  it('are switched by one flag, and nothing else is taken', () => {
    expect(setAlarmSwitchSchema.parse({ enabled: false })).toEqual({ enabled: false })
    expect(() => setAlarmSwitchSchema.parse({ enabled: false, kind: 'runner_down' })).toThrow('Unrecognized')
    expect(() => setAlarmSwitchSchema.parse({})).toThrow('Invalid')
  })

  it('are told to the scripts as names alone, in an answer of one field', () => {
    expect(alarmSwitchesOffSchema.parse({ off: ['disk_full'] })).toEqual({ off: ['disk_full'] })
    expect(() => alarmSwitchesOffSchema.parse({ off: ['other'] })).toThrow('Invalid')
    expect(API_ROUTES.getAlarmSwitchesOff.path).toBe('/alarm-switches')
    expect(API_ROUTES.setAlarmSwitch.path).toBe('/admin/alarm-switches/{kind}')
  })

  it('has the medium and the low incidents off at first, and every other kind on', () => {
    expect(ALARM_KINDS_OFF_AT_FIRST).toEqual(['incident_medium', 'incident_low'])
    expect(ALARM_KIND_IDS.filter((id) => !alarmKindIsOnAtFirst(id))).toEqual(ALARM_KINDS_OFF_AT_FIRST)
    expect(alarmKindIsOnAtFirst('incident_critical')).toBe(true)
    expect(alarmKindIsOnAtFirst('report_new')).toBe(true)
    expect(alarmKindOf('report_new').ends).toBe(false)
    expect(alarmKindOf('incident_high').ends).toBe(true)
  })
})
